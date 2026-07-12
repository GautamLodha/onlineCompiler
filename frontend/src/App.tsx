import { useState, useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";

interface CodeResult {
  status: "success" | "runtime_error" | "compile_error" | "timeout" | "error";
  output?: string;
  error?: string;
}

// Complete Language Config Templates mapped explicitly
const BOILERPLATES: Record<string, string> = {
  "c++": `#include <iostream>\n\nint main() {\n    std::cout << "Neural IDE Initialized..." << std::endl;\n    return 0;\n}`,
  js: `console.log("Neural IDE Initialized...");`,
  java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Neural IDE Initialized...");\n    }\n}`,
  python: `print("Neural IDE Initialized...")`,
};

async function runCode(code: string, language: string, input: string): Promise<CodeResult> {
  // Step 1: submit the job
  const submitRes = await fetch("http://localhost:4000/api/problems", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: 1, code, language, input }),
  });

  if (!submitRes.ok) {
    throw new Error("Failed to submit code");
  }

  const { jobId } = await submitRes.json();

  // Step 2: poll until done (with a max wait limit)
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const maxAttempts = 30; // ~30 seconds max wait

    const interval = setInterval(async () => {
      attempts++;

      if (attempts > maxAttempts) {
        clearInterval(interval);
        reject(new Error("Timed out waiting for result"));
        return;
      }

      try {
        const statusRes = await fetch(`http://localhost:4000/api/problems/${jobId}`);
        const data = await statusRes.json();

        if (data.state === "completed" || data.state === "failed") {
          clearInterval(interval);
          resolve(data.result);
        }
      } catch (err) {
        clearInterval(interval);
        reject(err);
      }
    }, 1000);
  });
}

export function App() {
  const [language, setLanguage] = useState("c++");
  const [code, setCode] = useState(BOILERPLATES["c++"]);
  const [userInput, setUserInput] = useState("");
  const [output, setOutput] = useState<CodeResult | null>(null);
  const [loading, setLoading] = useState(false);
  
  // Height tracking constraints for the bottom drag split panel
  const [panelHeight, setPanelHeight] = useState(208);
  const isDraggingRef = useRef(false);

  // Map internal dropdown state options directly to Monaco identifiers
  const getMonacoLanguage = (lang: string) => {
    if (lang === "c++") return "cpp";
    if (lang === "js") return "javascript";
    return lang; // java & python map natively
  };

  // Update editor state template instantly when language changes
  const handleLanguageChange = (newLang: string) => {
    setLanguage(newLang);
    setCode(BOILERPLATES[newLang] || "");
  };

  async function handleRun() {
    if (loading) return;
    setLoading(true);
    setOutput(null);
    try {
      const result = await runCode(code, language, userInput);
      setOutput(result);
    } catch (err: any) {
      setOutput({ status: "error", error: err.message ?? "Failed to execute code." });
    } finally {
      setLoading(false);
    }
  }

  // Keyboard Event Shortcut Pipeline (CTRL/CMD + ENTER)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        handleRun();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [code, language, userInput, loading]); // Keep deps synchronized

  // Handle Dragging Resize Logic for the Terminal Panel
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const newHeight = window.innerHeight - e.clientY;
      if (newHeight > 80 && newHeight < window.innerHeight * 0.7) {
        setPanelHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      document.body.style.cursor = "default";
      document.body.style.userSelect = "auto";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const isSuccess = output?.status === "success";
  const displayText = isSuccess ? output?.output : output?.error;

  return (
    <div className="flex flex-col h-screen bg-[#0d0f12] text-gray-300 font-sans select-none border-b-8 border-blue-600">
      
      {/* HEADER BAR */}
      <header className="flex items-center justify-between px-4 py-2 bg-[#090b0d] border-b border-[#1f242e] h-14 z-10">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 font-mono tracking-wider font-bold text-blue-400 text-sm">
            <span className="bg-blue-600/20 p-1 rounded border border-blue-500/30">⛃</span>
            NEURAL_IDE
          </div>
          
          {/* Language Picker Dropdown */}
          <div className="relative">
            <select
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="bg-[#161a23] border border-[#2d3545] rounded px-3 py-1 text-xs font-mono text-gray-300 focus:outline-none focus:border-blue-500 appearance-none cursor-pointer pr-8"
            >
              <option value="c++">C++ 20</option>
              <option value="js">JavaScript (Node)</option>
              <option value="java">Java (JDK 21)</option>
              <option value="python">Python 3</option>
            </select>
            <div className="absolute inset-y-0 right-2 flex items-center pointer-events-none text-gray-500 text-[10px]">
              ▼
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleRun}
            disabled={loading}
            className={`px-5 py-1.5 rounded text-xs font-bold font-mono tracking-wide uppercase transition-colors ${
              loading 
                ? "bg-emerald-700/50 text-emerald-300 cursor-not-allowed" 
                : "bg-[#00b074] hover:bg-[#009662] text-[#051e14]"
            }`}
          >
            {loading ? "Running..." : "▶ Run"}
          </button>
        </div>
      </header>

      {/* CORE WORKSPACE WINDOW */}
      <div className="flex flex-1 overflow-hidden">
        
        {/* WORKSPACE STACK (EDITOR + PANELS) */}
        <main className="flex-1 flex flex-col overflow-hidden">
          
          {/* TAB BAR HEADER */}
          <div className="bg-[#0b0d10] border-b border-[#1f242e] flex items-center px-4 h-9">
            <div className="bg-[#13171f] border-t-2 border-blue-500 px-4 h-full flex items-center gap-2 text-xs font-mono text-gray-200">
              📄 main.{language === "c++" ? "cpp" : language === "js" ? "js" : language === "java" ? "java" : "py"}
            </div>
          </div>

          {/* MONACO CODE EDITOR CONTAINER */}
          <div className="flex-1 min-h-[20%] bg-[#0d0f12] overflow-hidden pt-2">
            <Editor
              height="100%"
              theme="vs-dark"
              language={getMonacoLanguage(language)}
              value={code}
              onChange={(value) => setCode(value ?? "")}
              options={{
                fontSize: 13,
                fontFamily: "var(--font-mono), monospace",
                minimap: { enabled: false },
                automaticLayout: true,
                padding: { top: 8 },
                background: "#0d0f12",
              }}
              loading={<div className="text-xs font-mono p-4 text-gray-500">Loading IDE Kernel...</div>}
            />
          </div>

          {/* DRAGGABLE RESIZE SPLITTER BAR */}
          <div 
            onMouseDown={startResize}
            className="h-1 bg-[#1f242e] hover:bg-blue-500 cursor-ns-resize transition-colors z-20 w-full"
          />

          {/* LOWER CONSOLE PANEL SPLIT */}
          <div 
            style={{ height: `${panelHeight}px` }}
            className="border-t border-[#1f242e] bg-[#090b0d] flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-[#1f242e] overflow-hidden"
          >
            {/* TERMINAL STANDARD INPUT BLOCK */}
            <div className="flex-1 flex flex-col p-3 overflow-hidden">
              <div className="text-[10px] font-mono uppercase tracking-wider text-gray-500 font-bold mb-1">
                Input
              </div>
              <textarea
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder="Type input here..."
                className="w-full flex-1 bg-transparent text-gray-300 font-mono text-xs focus:outline-none resize-none placeholder-gray-600"
              />
            </div>

            {/* TERMINAL STANDARD OUTPUT BLOCK */}
            <div className="flex-1 flex flex-col p-3 overflow-hidden bg-[#07090b]">
              <div className="text-[10px] font-mono uppercase tracking-wider text-gray-500 font-bold mb-1">
                Output
              </div>
              
              <div className="flex-1 font-mono text-xs overflow-y-auto space-y-2">
                {output && (
                  <div className={`text-[11px] font-bold ${isSuccess ? "text-emerald-500" : "text-red-400"}`}>
                    [{output.status === "success" ? "Success" : "Error"}] Execution completed.
                  </div>
                )}
                
                {displayText ? (
                  <pre className="whitespace-pre-wrap break-all text-gray-300">
                    {displayText}
                  </pre>
                ) : (
                  <div className="text-gray-600 italic text-[11px]">
                    {loading ? "Processing task..." : "No output logs available."}
                  </div>
                )}
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
}

export default App;