// console.log("Hello via Bun!");
import express from 'express';
import redis from 'redis';

const client = redis.createClient();
client.connect()

const app = express()

app.use(express.json());

app.post('/submission',(req,res)=>{
    const {userId,questionId,code,language} = req.body;
    client.lPush('problems',JSON.stringify({userId,questionId,code,language}))
    res.json({message : "processing"})
})

app.listen(3000);