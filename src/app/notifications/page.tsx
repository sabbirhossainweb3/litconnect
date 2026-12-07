"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

type Notice = { id:string; user_id:string; actor_id:string|null; post_id:string|null; kind:"like"|"comment"|"reply"|"follow"; message:string; is_read:boolean; created_at:string };
type Person = { id:string; username:string; display_name?:string; avatar_url:string|null };

export default function NotificationsPage(){
  const db=useMemo(()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;return url&&key?createClient(url,key):null;},[]);
  const [session,setSession]=useState<Session|null>(null);
  const [items,setItems]=useState<Notice[]>([]);
  const [people,setPeople]=useState<Record<string,Person>>({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    if(!db||!session?.user.id)return;
    const {data,error}=await db.from("notifications").select("id,user_id,actor_id,post_id,kind,message,is_read,created_at").eq("user_id",session.user.id).order("created_at",{ascending:false}).limit(100);
    if(error){setError(error.message);setLoading(false);return;}
    const rows=(data||[]) as Notice[];setItems(rows);
    const ids=Array.from(new Set(rows.map(n=>n.actor_id).filter(Boolean))) as string[];
    const {data:profiles}=ids.length?await db.from("profiles").select("id,username,display_name,avatar_url").in("id",ids):{data:[] as Person[]};
    const map:Record<string,Person>={};(profiles||[]).forEach((person:any)=>map[person.id]=person);setPeople(map);setLoading(false);
  },[db,session?.user.id]);
  useEffect(()=>{if(!db)return;db.auth.getSession().then(({data})=>{setSession(data.session);if(!data.session)setLoading(false);});const {data:listener}=db.auth.onAuthStateChange((_event,next)=>{setSession(next);if(!next)setLoading(false);});return()=>listener.subscription.unsubscribe();},[db]);
  useEffect(()=>{if(session?.user.id)load();},[session?.user.id,load]);
  async function markAllRead(){if(!db||!session)return;const {error}=await db.from("notifications").update({is_read:true}).eq("user_id",session.user.id).eq("is_read",false);if(error)setError(error.message);else setItems(old=>old.map(n=>({...n,is_read:true})));}
  async function markRead(id:string){if(!db)return;const {error}=await db.from("notifications").update({is_read:true}).eq("id",id);if(error)setError(error.message);else setItems(old=>old.map(n=>n.id===id?{...n,is_read:true}:n));}
  const unread=items.filter(n=>!n.is_read).length;
  return <main className="notifications-page"><header className="notifications-top"><a href="/">← Home</a><b>Notifications</b><button className="quiet" onClick={load}>Refresh</button></header>
    {!session?<div className="notifications-empty"><b>Sign in to see your notifications</b><a className="primary" href="/">Go to LitConnect</a></div>:<><div className="notifications-heading"><div><h1>Notifications</h1><p>Likes, replies, comments and new followers.</p></div><button className="outline" onClick={markAllRead} disabled={!unread}>Mark all read</button></div>
      {error&&<div className="notice">{error}</div>}
      {loading?<div className="notifications-empty">Loading activity...</div>:items.length===0?<div className="notifications-empty"><b>You’re all caught up</b><p>When someone likes, replies, comments or follows you, it will show up here.</p></div>:<div className="notification-list">{items.map(n=>{const person=n.actor_id?people[n.actor_id]:null;const name=person?.display_name||person?.username||"A member";const href=n.actor_id?"/profile/"+n.actor_id:"/";return <article className={n.is_read?"notification-item":"notification-item unread"} key={n.id} onClick={()=>{if(!n.is_read)markRead(n.id);}}><a className="notification-avatar" href={href}>{person?.avatar_url?<img src={person.avatar_url} alt=""/>:<span>{name.slice(0,1).toUpperCase()}</span>}</a><div className="notification-copy"><b>{name}</b><p>{n.message||({like:"liked your post",comment:"commented on your post",reply:"replied to your comment",follow:"started following you"} as Record<string,string>)[n.kind]}</p><small>{new Date(n.created_at).toLocaleString()}</small>{n.post_id&&<a className="notification-post-link" href={"/#post-"+n.post_id}>View post ↗</a>}</div>{!n.is_read&&<span className="notification-dot"/>}</article>;})}</div>}</>}</main>;
}