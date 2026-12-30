import mongoose from 'mongoose';
const { Schema } = mongoose;
const user = new Schema({ email: {type:String, required:true, unique:true}, name:{type:String,required:true}, passwordHash:{type:String,required:true,select:false}}, {timestamps:true});
const session = new Schema({ user:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true}, tokenHash:{type:String,required:true,unique:true}, expiresAt:{type:Date,required:true,index:{expires:0}} });
const ticket = new Schema({
 owner:{type:Schema.Types.ObjectId,ref:'User',required:true},
 title:{type:String,required:true,trim:true,maxlength:140}, description:{type:String,default:'',maxlength:3000},
 project:{type:String,required:true,trim:true,maxlength:60},
 status:{type:String,enum:['Backlog','In progress','Review','Done'],default:'Backlog'},
 priority:{type:String,enum:['Low','Medium','High','Urgent'],default:'Medium'},
 dueDate:{type:String,default:null}, revision:{type:Number,default:0},
 history:[{_id:false,from:String,to:String,at:Date}]
}, {timestamps:true});
ticket.index({owner:1,status:1,updatedAt:-1});
ticket.index({owner:1,project:1});
export const User=mongoose.model('User',user);
export const Session=mongoose.model('Session',session);
export const Ticket=mongoose.model('Ticket',ticket);
