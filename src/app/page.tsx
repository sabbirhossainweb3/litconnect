"use client";
import { useCallback,useEffect,useMemo,useState, type FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";

export default function Home(){
 const db=useMemo(()=>{const u=process.env.NEXT_PUBLIC_SUPABASE_URL;const k=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;return u&&k?createClient(u,k):null},[]);
 const [session,setSession]=useState<any>(null);
 const [posts,setPosts]=useState<any[]>([]);
 const [email,setEmail]=useState(""); const [authOpen,setAuthOpen]=useState(false); const [authMsg,setAuthMsg]=useState("");
 const [draft,setDraft]=useState(""); const [category,setCategory]=useState("General"); const [busy,setBusy]=useState(false);
 const [filter,setFilter]=useState("For you"); const [view,setView]=useState("Home");
 const [commentsFor,setCommentsFor]=useState<string|null>(null); const [comments,setComments]=useState<any[]>([]); const [commentDraft,setCommentDraft]=useState("");
 const [chat,setChat]=useState<any[]>([]); const [chatDraft,setChatDraft]=useState(""); const [notice,setNotice]=useState("");

 const refresh=useCallback(async()=>{
  if(!db)return;
  const {data,error}=await db.from("posts").select("id,user_id,category,content,created_at").eq("is_hidden",false).order("created_at",{ascending:false}).limit(50);
  if(error){setNotice(error.message);return}
  const rows=data||[];
  const ids=rows.map((p:any)=>p.id);
  const [likes,comments]=ids.length?await Promise.all([
   db.from("post_likes").select("post_id,user_id").in("��󞀀