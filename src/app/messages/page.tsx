"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

type Profile={id:string;username:string;display_name?:string;avatar_url:string|null};
type DM={id:string;sender_id:string;recipient_id:string;content:string;created_at:string;read_at:string|null};
type Conversation={profile:Profile;last:DM;unread:number};

export default function MessagesPage(){
  const db=useMemo(()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;return url&&key?createClient(url,key):null;},[]);
  const [session,setSession]=useState<Session|null>(null);
  const [conversations,setConversations]=useState<Conversation[]>([]);
  const [selectedId,setSelectedId]=useState("");
  const [selectedProfile,setSelectedProfile]=useState<Profile|null>(null);
  const [messages,setMessages]=useState<DM[]>([]);
  const [draft,setDraft]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [loading,setLoading]=useState(true);

  const loadInbox=useCallback(async()=>{
    if(!db||!session?.user.id)return;
    const {data,error}=await db.from("dm_messages").select("id,sender_id,recipient_id,content,created_at,read_at").order("created_at",{ascending:false}).limit(300);
    if(error){setNotice(error.message);return;}
    const rows=(data||[]) as DM[];
    const partnerIds=Array.from(new Set(rows.map(m=>m.sender_id===session.user.id?m.recipient_id:m.sender_id)));
    const {data:profiles}=partnerIds.length?await db.from("profiles").select("id,username,display_name,avatar_url").in("id",partnerIds):{data:[] as any[]};
    const map=new Map((profiles||[]).map((p:any)=>[p.id,p as Profile]));
    const items:Conversation[]=[];
    for(const id of partnerIds){const own=rows.filter(m=>m.sender_id===id||m.recipient_id===id);const last=own[0];const profile=map.get(id);if(profile&&last)items.push({profile,last,unread:own.filter(m=>m.sender_id===id&&m.recipient_id===session.user.id&&!m.read_at).length});}
    items.sort((a,b)=>new Date(b.last.created_at).getTime()-new Date(a.last.created_at).getTime());
    setConversations(items);
    if(selectedId&&!map.has(selectedId)&&selectedId!==session.user.id)setSelectedProfile(null);
  },[db,session?.user.id,selectedId]);

  const loadThread=useCallback(async(id:string)=>{
    if(!db||!session?.user.id||!id)return;
    setSelectedProfile({id,username:"member",display_name:"Loading member...",avatar_url:null});
    const {data:person,error:profileError}=await db.from("profiles").select("id,username,display_name,avatar_url").eq("id",id).maybeSingle();
    if(profileError)setNotice("Could not load member profile: "+profileError.message);
    setSelectedProfile((person as Profile|null)||{id,username:"member",display_name:"LitConnect member",avatar_url:null});
    const {data,error}=await db.from("dm_messages").select("id,sender_id,recipient_id,content,created_at,read_at")
      .or(`and(sender_id.eq.${session.user.id},recipient_id.eq.${id}),and(sender_id.eq.${id},recipient_id.eq.${session.user.id})`)
      .order("created_at",{ascending:true}).limit(300);
    if(error){setNotice(error.message);return;}
    setMessages((data||[]) as DM[]);
    await db.from("dm_messages").update({read_at:new Date().toISOString()}).eq("sender_id",id).eq("recipient_id",session.user.id).is("read_at",null);
  },[db,session?.user.id]);

  useEffect(()=>{
    if(!db)return;
    db.auth.getSession().then(({data})=>{setSession(data.session);if(!data.session)setLoading(false);});
    const {data:listener}=db.auth.onAuthStateChange((_event,next)=>{setSession(next);if(!next)setLoading(false);});
    return()=>listener.subscription.unsubscribe();
  },[db]);

  useEffect(()=>{
    if(!session?.user.id)return;
    const requested=new URLSearchParams(window.location.search).get("to")||"";
    if(requested&&requested!==session.user.id)setSelectedId(requested);
    setLoading(false);
  },[session?.user.id]);

  useEffect(()=>{if(session?.user.id)loadInbox();},[session?.user.id,loadInbox]);
  useEffect(()=>{if(selectedId&&session?.user.id)loadThread(selectedId);else{setMessages([]);setSelectedProfile(null);}},[selectedId,session?.user.id,loadThread]);
  useEffect(()=>{
    if(!db||!session?.user.id)return;
    const channel=db.channel(`dm-inbox-${session.user.id}`).on("postgres_changes",{event:"INSERT",schema:"public",table:"dm_messages"},(payload:any)=>{
      const row=payload.new as DM;
      if(row.sender_id===session.user.id||row.recipient_id===session.user.id){loadInbox();if(selectedId&&(row.sender_id===selectedId||row.recipient_id===selectedId))loadThread(selectedId);}
    }).subscribe();
    return()=>{db.removeChannel(channel);};
  },[db,session?.user.id,selectedId,loadInbox,loadThread]);

  async function sendMessage(event:FormEvent){
    event.preventDefault();
    if(!db||!session||!selectedId||!draft.trim()||busy)return;
    setBusy(true);
    const {error}=await db.from("dm_messages").insert({sender_id:session.user.id,recipient_id:selectedId,content:draft.trim()});
    setBusy(false);
    if(error)setNotice(error.message);else{setDraft("");await Promise.all([loadThread(selectedId),loadInbox()]);}
  }

  function openConversation(id:string){
    setSelectedId(id);
    window.history.replaceState({}, "", `/messages?to=${id}`);
  }

  if(loading)return <main className="messages-page"><p>Loading messages...</p></main>;
  if(!session)return <main className="messages-page"><header className="messages-top"><a href="/">← Home</a><b>Messages</b></header><div className="empty"><b>Sign in to use private messages</b><p>Open LitConnect and sign in first, then come back here.</p><a className="primary message-signin" href="/">Go to sign in</a></div></main>;

  return <main className="messages-page">
    <header className="messages-top"><a href="/">← Home</a><b>Messages</b><a href={`/profile/${session.user.id}`}>My profile</a></header>
    {notice&&<div className="notice">{notice}<button onClick={()=>setNotice("")}>Dismiss</button></div>}
    <div className="dm-layout">
      <aside className="dm-inbox"><div className="dm-inbox-title"><h1>Messages</h1><small>Your private conversations</small></div>
        {conversations.length?conversations.map(c=><button className={selectedId===c.profile.id?"dm-person selected":"dm-person"} key={c.profile.id} onClick={()=>openConversation(c.profile.id)}>{c.profile.avatar_url?<img src={c.profile.avatar_url} alt=""/>:<span className="avatar">{(c.profile.display_name||c.profile.username||"M").slice(0,1).toUpperCase()}</span>}<span className="dm-person-copy"><b>{c.profile.display_name||c.profile.username}</b><small>{c.last.content}</small></span>{c.unread>0&&<i>{c.unread}</i>}</button>):<div className="dm-empty">No conversations yet.<br/>Visit a member profile and tap Message.</div>}
      </aside>
      <section className="dm-thread">
        {selectedId?<><header className="dm-thread-head"><a href={`/profile/${selectedId}`}>{selectedProfile?.avatar_url?<img src={selectedProfile.avatar_url} alt=""/>:<span className="avatar">{(selectedProfile?.display_name||selectedProfile?.username||"M").slice(0,1).toUpperCase()}</span>}</a><div><b>{selectedProfile?.display_name||selectedProfile?.username||"Loading member..."}</b><small>{selectedProfile?.username?"@"+selectedProfile.username:"Private conversation"}</small></div><a className="quiet" href={`/profile/${selectedId}`}>View profile</a></header>
          <div className="dm-message-list">{messages.length?messages.map(m=><div className={m.sender_id===session.user.id?"dm-bubble mine":"dm-bubble"} key={m.id}><p>{m.content}</p><small>{new Date(m.created_at).toLocaleString()}</small></div>):<div className="dm-first"><b>Start a conversation</b><span>Send a private message to {selectedProfile?.display_name||selectedProfile?.username||"this member"}.</span></div>}</div>
          <form className="dm-compose" onSubmit={sendMessage}><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a private message..." maxLength={4000}/><button className="primary" disabled={!draft.trim()||busy}>{busy?"Sending...":"Send"}</button></form>
        </>:<div className="dm-welcome"><span className="dm-icon">✉</span><h2>Select a conversation</h2><p>Choose a member from your inbox, or open any profile and press Message.</p></div>}
      </section>
    </div>
  </main>;
}
