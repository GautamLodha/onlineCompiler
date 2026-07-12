import { Queue } from "bullmq";

export const problemQueue = new Queue('problems',{
    connection : {host : '127.0.0.1',port : 6379}
})