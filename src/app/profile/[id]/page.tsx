"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { createClient, type Session } from "@supabase/supabase-js";

type Profile = { id:string; username:string; display_name?:string; bio:string; avatar_url:string|null; cover_url?:string|null; location?:string; website?:string; created_at:string };
type Post = { id:string; content:string; image_path:string|null; nft_url:string|null; created_at:string; category:string };

export default function ProfilePage() {
  const params = useParams<{ id:string }>();
  const profileId = params.id;
  const db = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url,key) : null;
  }, []);
  const [session,setSession] = useState<Session|null>(null);
  const [authReady,setAuthReady] = useState(false);
  const [profile,setProfile] = useState<Profile|null>(null);
  const [posts,setPosts] = useState<Post[]>([]);
  const [followers,setFollowers] = useState(0);
  const [following,setFollowing] = useState(0);
  const [isFollowing,setIsFollowing] = useState(false);
  const [editing,setEditing] = useState(false);
  const [displayName,setDisplayName] = useState("");
  const [username,setUsername] = useState("");
  const [bio,setBio] = useState("");
  const [location,setLocation] = useState("");
  const [website,setWebsite] = useState("");
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");

  const loadProfile = useCallback(async () => {
    if (!db || !profileId) return;
    const [{data,error},{data:postRows},{data:followerRows},{data:followingRows}] = await Promise.all([
      db.from("profiles").select("id,username,display_name,bio,avatar_url,cover_url,location,website,created_at").eq("id",profileId).maybeSingle(),
      db.from("posts").select("id,content,image_path,nft_url,created_at,category").eq("user_id",profileId).eq("is_hidden",false).order("created_at",{ascending:false}).limit(30),
      db.from("follows").select("follower_id").eq("following_id",profileId),
      db.from("follows").select("following_id").eq("follower_id",profileId)
    ]);
    if (error) { setNotice(error.message); return; }
    setProfile(data as Profile|null);
    setPosts((postRows||[]) as Post[]);
    setFollowers((followerRows||[]).length);
    setFollowing((followingRows||[]).length);
    if (data) {
      setDisplayName(data.display_name||"");
      setUsername(data.username||"");
      setBio(data.bio||"");
      setLocation(data.location||"");
      setWebsite(data.website||"");
    }
  },[db,profileId]);

  useEffect(() => {
    if (!db) return;
    db.auth.getSession().then(({data})=>{setSession(data.session);setAuthReady(true);});
    const {data:listener}=db.auth.onAuthStateChange((_event,next)=>{setSession(next);setAuthReady(true);});
    return ()=>listener.subscription.unsubscribe();
  },[db]);

  useEffect(()=>{loadProfile();},[loadProfile]);
  useEffect(()=>{
    if (!db || !session?.user.id || session.user.id===profileId) { setIsFollowing(false); return; }
    db.from("follows").select("follower_id").eq("follower_id",session.user.id).eq("following_id",profileId).maybeSingle().then(({data})=>setIsFollowing(!!data));
  },[db,session?.user.id,profileId]);

  const ownProfile = !!session && session.user.id===profileId;

  async function saveProfile(event:FormEvent) {
    event.preventDefault();
    if (!db || !session || !ownProfile) return;
    const cleanUsername=username.trim().replace(/^@/,"");
    if (cleanUsername.length<2 || cleanUsername.length>32) { setNotice("Username must be 2–32 characters."); return; }
    setBusy(true);
    const {error}=await db.from("profiles").update({
      username:cleanUsername,
      display_name:displayName.trim().slice(0,60),
      bio:bio.trim().slice(0,240),
      location:location.trim().slice(0,80),
      website:website.trim().slice(0,200),
      updated_at:new Date().toISOString()
    }).eq("id",session.user.id);
    setBusy(false);
    if(error) setNotice(error.message); else { setNotice("Profile updated."); setEditing(false); await loadProfile(); }
  }

  async function uploadProfileImage(event:ChangeEvent<HTMLInputElement>,kind:"avatar"|"cover") {
    const file=event.target.files?.[0];
    if(!file || !db || !session || !ownProfile) return;
    if(file.size>5*1024*1024) { setNotice("Image must be 5 MB or smaller."); event.target.value=""; return; }
    setBusy(true);
    const ext=(file.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"");
    const path=`${session.user.id}/profile/${kind}-${crypto.randomUUID()}.${ext}`;
    const {error:uploadError}=await db.storage.from("community-images").upload(path,file,{contentType:file.type,upsert:false,cacheControl:"3600"});
    if(uploadError) { setBusy(false); setNotice(uploadError.message); return; }
    const url=db.storage.from("community-images").getPublicUrl(path).data.publicUrl;
    const column=kind==="avatar"?"avatar_url":"cover_url";
    const {error}=await db.from("profiles").update({[column]:url,updated_at:new Date().toISOString()}).eq("id",session.user.id);
    setBusy(false);
    if(error) setNotice(error.message); else { setNotice(kind==="avatar"?"Profile photo updated.":"Cover photo updated."); await loadProfile(); }
    event.target.value="";
  }

  async function toggleFollow() {
    if(!db || !session) { setNotice("Sign in to follow members."); return; }
    if(ownProfile || !profile) return;
    setBusy(true);
    const result=isFollowing
      ? await db.from("follows").delete().eq("follower_id",session.user.id).eq("following_id",profileId)
      : await db.from("follows").insert({follower_id:session.user.id,following_id:profileId});
    setBusy(false);
    if(result.error) setNotice(result.error.message);
    else { setIsFollowing(!isFollowing); setFollowers(v=>v+(isFollowing?-1:1)); }
  }

  if(!profile) return <main className="profile-page"><header className="profile-top"><a href="/">← Home</a><b>Profile</b></header><div className="profile-loading">{notice||"Loading profile..."}</div></main>;

  return <main className="profile-page">
    <header className="profile-top"><a href="/">← Home</a><div><b>{profile.display_name||profile.username}</b><small>{posts.length} posts</small></div><a href="/messages">Messages</a></header>
    {notice && <div className="notice">{notice}<button onClick={()=>setNotice("")}>Dismiss</button></div>}
    <section className="profile-cover" style={profile.cover_url?{backgroundImage:`url("${profile.cover_url}")`}:undefined}>
      {ownProfile && <label className="cover-edit">Edit cover<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>uploadProfileImage(e,"cover")} disabled={busy}/></label>}
    </section>
    <section className="profile-identity">
      <div className="profile-avatar-wrap">{profile.avatar_url?<img className="profile-avatar" src={profile.avatar_url} alt="Profile"/>:<span className="profile-avatar profile-avatar-fallback">{(profile.display_name||profile.username||"M").slice(0,1).toUpperCase()}</span>}
        {ownProfile && <label className="avatar-edit">Change photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>uploadProfileImage(e,"avatar")} disabled={busy}/></label>}
      </div>
      <div className="profile-actions">
        {!authReady ? <span className="profile-action-loading">Loading account…</span> : ownProfile ? <><button className="outline" onClick={()=>setEditing(v=>!v)}>{editing?"Close editor":"Edit profile"}</button><a className="outline profile-message" href="/notifications">Notifications</a></> : session ? <><button className={isFollowing?"outline":"primary"} onClick={toggleFollow} disabled={busy}>{isFollowing?"Following":"＋ Follow"}</button><a className="outline profile-message" href={"/messages?to="+profile.id}>Message</a></> : <button className="primary" onClick={()=>setNotice("Sign in to follow or message members.")}>Sign in to connect</button>}
      </div>
      <h1>{profile.display_name||profile.username}</h1><div className="profile-handle">@{profile.username}</div>
      {profile.bio&&<p className="profile-bio">{profile.bio}</p>}
      <div className="profile-details">{profile.location&&<span>⌖ {profile.location}</span>}{profile.website&&<a href={/^https?:\/\//i.test(profile.website)?profile.website:`https://${profile.website}`} target="_blank" rel="noreferrer">↗ {profile.website.replace(/^https?:\/\//,"")}</a>}<span>Joined {new Date(profile.created_at).toLocaleDateString(undefined,{month:"long",year:"numeric"})}</span></div>
      <div className="profile-stats"><span><b>{following}</b> Following</span><span><b>{followers}</b> Followers</span></div>
      {ownProfile && <div className="profile-account"><div><small>ACCOUNT</small><b>Signed in as</b><span>{session?.user.email}</span></div><button className="outline" onClick={async()=>{await db?.auth.signOut();window.location.href="/";}}>Sign out</button></div>}
    </section>
    {editing&&ownProfile&&<form className="profile-editor" onSubmit={saveProfile}><h2>Edit profile</h2><label>Display name<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={60} placeholder="Your name"/></label><label>Username<input value={username} onChange={e=>setUsername(e.target.value)} maxLength={32} placeholder="username"/></label><label>Bio<textarea value={bio} onChange={e=>setBio(e.target.value)} maxLength={240} rows={3} placeholder="Tell the community about yourself"/></label><label>Location<input value={location} onChange={e=>setLocation(e.target.value)} maxLength={80} placeholder="Your location"/></label><label>Website<input value={website} onChange={e=>setWebsite(e.target.value)} maxLength={200} placeholder="https://example.com"/></label><button className="primary" disabled={busy}>{busy?"Saving...":"Save profile"}</button></form>}
    <div className="profile-tabs"><b>Posts</b><span>Replies</span><span>Media</span></div>
    <section className="profile-posts">{posts.length?posts.map(post=><article className="post" key={post.id}><small>{new Date(post.created_at).toLocaleString()} · {post.category}</small>{post.content&&<p className="post-content">{post.content}</p>}{post.image_path&&<img className="post-image" src={post.image_path} alt="Post attachment"/>}{post.nft_url&&<a className="post-link" href={post.nft_url} target="_blank" rel="noreferrer">↗ Open shared link</a>}</article>):<div className="empty"><b>No posts yet</b><p>When this member posts, they will appear here.</p></div>}</section>
  </main>;
}
