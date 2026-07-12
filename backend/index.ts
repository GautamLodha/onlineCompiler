
import express from 'express';
import { problemQueue } from './queue';
import cors from 'cors'
const app = express()
app.use(cors());
app.use(express.json());

app.post('/api/problems',async (req,res)=>{
    const {code,language,input} = req.body;
    const job = await problemQueue.add('problems',{
        code,language,input
    })
    res.status(200).json({jobId : job.id});
})

app.get('/api/problems/:jobId',async (req,res)=>{
    const job = await problemQueue.getJob(req.params.jobId);
    if(!job){
        return res.status(404).json({ error: 'Job not found' });
    }
    const state = await job.getState()
    return res.json({
        jobId : job.id,
        state : state,
        result : job.returnvalue ?? null
    })
})

app.listen(4000);