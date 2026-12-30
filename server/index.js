import mongoose from 'mongoose';
import {makeApp} from './app.js';
const uri=process.env.MONGODB_URI;
if(!uri)throw new Error('Set MONGODB_URI in .env');
await mongoose.connect(uri,{serverSelectionTimeoutMS:10000});
const server=makeApp({serveClient:true}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('SprintDesk listening'));
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>server.close(async()=>{await mongoose.disconnect();process.exit(0);}));
