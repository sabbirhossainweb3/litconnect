"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

type Post = { id: string; user_id: string; category: string; content: string; image_path?: string | null; nft_url?: string | null; created_at: string; username?: string; likes: number; comments: number; liked: boolean };
type Comment = { id: string; post_id: string; parent_id: string | null; user_id: string; content: string; created_at: string; username?: string };
type Message = { id: string; user_id: string; content: string; created_at: string; username?: string };

const categories = ["General", "Litecoin", "LitVM", "Builders", "Discussion", "NFT Showcase", "Creator Zone", "Marketplace", "Help"];

export default function Home() {
  const db = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);
  const [session, setSession] = useState<Session | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [email, setEmail] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [draft, setDraft] = useState("");
  const [linkDraft, setLinkDraft] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [category, setCategory] = useState("General");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("Home");
  const [filter, setFilter] = useState("For you");
  const [notice, setNotice] = useState("");
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [chat, setChat] = useState<Message[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [roomId, setRoomId] = useState<string | null>(null);

  const loadPosts = useCallback(async () => {
    if (!db) return;
    const { data, error } = await db.from("posts").select("id,user_id,category,content,image_path,nft_url,created_at").eq("is_hidden", false).order("created_at", { ascending: false }).limit(60);
    if (error) { setNotice(error.message); return; }
    const rows = data || [];
    const ids = rows.map((p: any) => p.id);
    const userIds = Array.from(new Set(rows.map((p: any) => p.user_id)));
    const [likesResult, commentsResult, profilesResult] = await Promise.all([
      ids.length ? db.from("post_likes").select("post_id,user_id").in("post_id", ids) : Promise.resolve({ data: [], error: null } as any),
      ids.length ? db.from("comments").select("post_id").is("parent_id", null).in("post_id", ids) : Promise.resolve({ data: [], error: null } as any),
      userIds.length ? db.from("profiles").select("id,username").in("id", userIds) : Promise.resolve({ data: [], error: null } as any)
    ]);
    const profileMap = new Map((profilesResult.data || []).map((p: any) => [p.id, p.username]));
    setPosts(rows.map((p: any) => ({
      ...p,
      username: profileMap.get(p.user_id) || "Community member",
      likes: (likesResult.data || []).filter((l: any) => l.post_id === p.id).length,
      comments: (commentsResult.data || []).filter((c: any) => c.post_id === p.id).length,
      liked: (likesResult.data || []).some((l: any) => l.post_id === p.id && l.user_id === session?.user.id)
    })));
  }, [db, session?.user.id]);

  const loadMembers = useCallback(async () => {
    if (!db) return;
    const { data, error } = await db.from("profiles").select("id,username,bio,avatar_url,created_at").order("created_at", { ascending: false }).limit(40);
    if (error) setNotice(error.message); else setMembers(data || []);
  }, [db]);

  const loadChat = useCallback(async () => {
    if (!db) return;
    const { data: room, error: roomError } = await db.from("chat_rooms").select("id").eq("slug", "general").maybeSingle();
    if (roomError || !room) { setNotice(roomError?.message || "General chat room is not set up yet."); return; }
    setRoomId(room.id);
    const { data, error } = await db.from("chat_messages").select("id,user_id,content,created_at").eq("room_id", room.id).order("created_at", { ascending: true }).limit(100);
    if (error) { setNotice(error.message); return; }
    const userIds = Array.from(new Set((data || []).map((m: any) => m.user_id)));
    const { data: profiles } = userIds.length ? await db.from("profiles").select("id,username").in("id", userIds) : { data: [] as any[] };
    const names = new Map((profiles || []).map((p: any) => [p.id, p.username]));
    setChat((data || []).map((m: any) => ({ ...m, username: names.get(m.user_id) || "Member" })));
  }, [db]);

  useEffect(() => {
    if (!db) return;
    db.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = db.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        db.from("profiles").upsert({ id: nextSession.user.id, username: nextSession.user.email?.split("@")[0] || "Creator" }, { onConflict: "id", ignoreDuplicates: true }).then(() => {});
      }
    });
    return () => listener.subscription.unsubscribe();
  }, [db]);

  useEffect(() => { loadPosts(); }, [loadPosts]);
  useEffect(() => { if (view === "Members" || view === "Leaderboard" || view === "Explore") loadMembers(); if (view === "Live Chat") loadChat(); }, [view, loadMembers, loadChat]);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!db || !email.trim()) return;
    setBusy(true); setAuthMessage("");
    const { error } = await db.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    setAuthMessage(error ? error.message : "Magic link sent. Check your email inbox.");
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!db || !session || (!draft.trim() && !imageFile && !linkDraft.trim())) return;
    setBusy(true);
    let imagePath: string | null = null;
    if (imageFile) {
      const safeName = imageFile.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
      const path = `${session.user.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await db.storage.from("community-images").upload(path, imageFile, {
        cacheControl: "3600",
        contentType: imageFile.type,
        upsert: false
      });
      if (uploadError) {
        setBusy(false);
        setNotice(uploadError.message);
        return;
      }
      imagePath = db.storage.from("community-images").getPublicUrl(path).data.publicUrl;
    }
    const link = linkDraft.trim();
    const { error } = await db.from("posts").insert({
      user_id: session.user.id,
      category,
      content: draft.trim(),
      image_path: imagePath,
      nft_url: link || null
    });
    setBusy(false);
    if (error) setNotice(error.message); else {
      setDraft("");
      setLinkDraft("");
      setImageFile(null);
      setImagePreview("");
      setNotice("Your post is live.");
      await loadPosts();
    }
  }

  async function sharePost(post: Post) {
    const url = `${window.location.origin}${window.location.pathname}#post-${post.id}`;
    const shareData = {
      title: `Post by ${post.username || "LitConnect member"} on LitConnect`,
      text: post.content?.slice(0, 220) || "Check out this post on LitConnect.",
      url
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setNotice("Post link copied. Share it anywhere.");
      } else {
        window.prompt("Copy this post link:", url);
      }
    } catch (error: any) {
      if (error?.name !== "AbortError") setNotice("Could not share this post. Please try again.");
    }
  }

  async function toggleLike(post: Post) {
    if (!db || !session) { setAuthOpen(true); return; }
    const result = post.liked
      ? await db.from("post_likes").delete().eq("post_id", post.id).eq("user_id", session.user.id)
      : await db.from("post_likes").insert({ post_id: post.id, user_id: session.user.id });
    if (result.error) setNotice(result.error.message); else await loadPosts();
  }

  async function openComments(postId: string) {
    if (!db) return;
    setCommentsFor(postId); setCommentDraft(""); setReplyTo(null);
    const { data, error } = await db.from("comments").select("id,post_id,parent_id,user_id,content,created_at").eq("post_id", postId).order("created_at", { ascending: true });
    if (error) { setNotice(error.message); return; }
    const ids = Array.from(new Set((data || []).map((c: any) => c.user_id)));
    const { data: profiles } = ids.length ? await db.from("profiles").select("id,username").in("id", ids) : { data: [] as any[] };
    const names = new Map((profiles || []).map((p: any) => [p.id, p.username]));
    setComments((data || []).map((c: any) => ({ ...c, username: names.get(c.user_id) || "Member" })));
  }

  async function sendComment(event: FormEvent) {
    event.preventDefault();
    if (!db || !session || !commentsFor || !commentDraft.trim()) { if (!session) setAuthOpen(true); return; }
    const { error } = await db.from("comments").insert({ post_id: commentsFor, user_id: session.user.id, parent_id: replyTo, content: commentDraft.trim() });
    if (error) setNotice(error.message); else { setCommentDraft(""); setReplyTo(null); await openComments(commentsFor); await loadPosts(); }
  }

  async function sendChat(event: FormEvent) {
    event.preventDefault();
    if (!db || !session || !roomId || !chatDraft.trim()) { if (!session) setAuthOpen(true); return; }
    const { error } = await db.from("chat_messages").insert({ room_id: roomId, user_id: session.user.id, content: chatDraft.trim() });
    if (error) setNotice(error.message); else { setChatDraft(""); await loadChat(); }
  }

  const discussionCategories = ["Discussion", "Help", "General", "Builders", "Litecoin", "LitVM"];
  const visiblePosts = view === "Discussions"
    ? posts.filter(p => discussionCategories.includes(p.category) && (filter === "For you" || p.category.toLowerCase() === filter.toLowerCase()))
    : view === "Explore" ? posts.slice(0, 8) : posts.filter(p => filter === "For you" || p.category.toLowerCase() === filter.toLowerCase());
  const title = view === "Discussions" ? "Discussions" : view;

  return (
    <main className="shell">
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brandmark">L</span><span>Lit<span>Connect</span></span></a>
        <div className="welcome"><b>Connect. Discuss. Build.</b><small>Litecoin and LitVM community</small></div>
        <p className="label">COMMUNITY</p>
        {["Home", "Explore", "Discussions", "Live Chat", "Members", "Leaderboard"].map(item => <button key={item} className={view === item ? "nav active" : "nav"} onClick={() => setView(item)}>{item}</button>)}
        <div className="sidebar-bottom">
          {session ? <><small className="muted">Signed in as</small><b className="user-email">{session.user.email}</b><button className="outline full" onClick={() => db?.auth.signOut()}>Sign out</button></> : <button className="primary full" onClick={() => setAuthOpen(true)}>Sign in / Join</button>}
          <small className="muted">Built for Litecoin and LitVM builders.</small>
        </div>
      </aside>

      <section className="maincol">
        <header className="topbar"><div><span className="eyebrow">LITCOIN COMMUNITY</span><h1>{title}</h1></div><button className="primary" onClick={() => session ? document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" }) : setAuthOpen(true)}>{session ? "Create post" : "Join community"}</button></header>
        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}>Dismiss</button></div>}

        {(view === "Home" || view === "Explore" || view === "Discussions") && <>
          {view === "Home" && <div className="home-intro"><span className="avatar">{session?.user.email?.slice(0,1).toUpperCase() || "L"}</span><div><b>Welcome to your community feed</b><small>Share updates, ask questions, and join the conversation.</small></div></div>}
          {view === "Discussions" && <div className="hero"><span className="eyebrow">COMMUNITY DISCUSSIONS</span><h2>Ask questions. Share ideas.</h2><p>Focused conversations about Litecoin, LitVM, building, and getting help from other members.</p></div>}
          {view === "Explore" && <><div className="hero"><span className="eyebrow">DISCOVER LITCONNECT</span><h2>Find topics and people<br/>building the ecosystem.</h2><p>Explore community topics, meet members and discover what people are sharing.</p></div><div className="section-heading"><div><h2>Explore topics</h2><p>Choose a topic to join its discussions</p></div></div><div className="topic-grid">{categories.map(topic => <button className="topic-card" key={topic} onClick={() => { setFilter(topic); setView("Discussions"); }}><b>{topic}</b><span>Browse conversations ↗</span></button>)}</div><div className="section-heading"><div><h2>Meet the community</h2><p>Recently joined members</p></div><button className="quiet" onClick={() => setView("Members")}>View all</button></div><div className="member-grid">{members.slice(0,6).map(m => <div className="member" key={m.id}><span className="avatar">{(m.username || "M").slice(0,1).toUpperCase()}</span><b>{m.username}</b><p>{m.bio || "Litecoin community member"}</p></div>)}</div></>}
          {view !== "Explore" && <div className="feed-tabs">{(view === "Home" ? ["For you", ...categories] : ["For you", ...discussionCategories]).map(item => <button key={item} className={filter === item ? "tab selected" : "tab"} onClick={() => setFilter(item)}>{item}</button>)}</div>}
          {view !== "Explore" && <form id="composer" className="composer" onSubmit={publish}>
            <div className="composer-head"><b>Share with the community</b><span>{session ? "Posting as a member" : "Sign in to publish"}</span></div>
            <textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="What are you building or thinking about?" maxLength={3000} disabled={!session}/>
            <input className="link-input" type="url" value={linkDraft} onChange={e => setLinkDraft(e.target.value)} placeholder="Add a link (https://...)" disabled={!session}/>
            <div className="composer-tools">
              <label className="attach-button" htmlFor="post-image">＋ Add photo</label>
              <input id="post-image" className="file-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={!session || busy} onChange={e => {
                const file = e.target.files?.[0] || null;
                if (!file) return;
                if (file.size > 5 * 1024 * 1024) { setNotice("Photo must be 5 MB or smaller."); e.currentTarget.value = ""; return; }
                setImageFile(file);
                setImagePreview(URL.createObjectURL(file));
              }}/>
              <span className="attachment-hint">JPG, PNG, WEBP or GIF · Max 5 MB</span>
              {imagePreview && <div className="image-preview-wrap"><img className="image-preview" src={imagePreview} alt="Selected photo preview"/><button type="button" className="remove-image" onClick={() => { setImageFile(null); setImagePreview(""); }}>Remove</button></div>}
            </div>
            <div className="composer-actions"><select value={category} onChange={e => setCategory(e.target.value)}>{categories.map(c => <option key={c}>{c}</option>)}</select><button className="primary" disabled={!session || busy || (!draft.trim() && !imageFile && !linkDraft.trim())}>{busy ? "Publishing..." : "Publish post"}</button></div>
          </form>}
          {view === "Explore" && <div className="section-heading"><div><h2>Latest community posts</h2><p>A quick look at what members are sharing</p></div><button className="quiet" onClick={loadPosts}>Refresh</button></div>}
          {view !== "Explore" && <div className="section-heading"><div><h2>{view === "Discussions" ? "Topic discussions" : "Community feed"}</h2><p>{view === "Discussions" ? "Questions, ideas and helpful conversations" : "Latest updates from members"}</p></div><button className="quiet" onClick={loadPosts}>Refresh</button></div>}
          {visiblePosts.length === 0 ? <div className="empty"><b>No posts here yet</b><p>Be the first to start a conversation.</p></div> : visiblePosts.map(post => <article className="post" id={`post-${post.id}`} key={post.id}>
            <div className="post-meta"><span className="avatar">{(post.username || "M").slice(0,1).toUpperCase()}</span><div><b>{post.username}</b><small>{new Date(post.created_at).toLocaleString()} · {post.category}</small></div></div>
            {post.content && <p className="post-content">{post.content}</p>}
            {post.image_path && <a className="post-image-link" href={post.image_path} target="_blank" rel="noreferrer"><img className="post-image" src={post.image_path} alt="Photo attached to community post" loading="lazy"/></a>}
            {post.nft_url && <a className="post-link" href={post.nft_url} target="_blank" rel="noopener noreferrer">↗ Open shared link</a>}
            <div className="post-actions"><button className={post.liked ? "action liked" : "action"} onClick={() => toggleLike(post)}>{post.liked ? "♥ Liked" : "♡ Like"} · {post.likes}</button><button className="action" onClick={() => openComments(post.id)}>💬 Reply · {post.comments}</button><button className="action" onClick={() => sharePost(post)}>↗ Share</button></div>
          </article>)}
        </>}

        {view === "Members" && <><div className="section-heading"><div><h2>Community members</h2><p>People building and supporting the ecosystem</p></div><button className="quiet" onClick={loadMembers}>Refresh</button></div><div className="member-grid">{members.map(m => <div className="member" key={m.id}><span className="avatar">{(m.username || "M").slice(0,1).toUpperCase()}</span><b>{m.username}</b><p>{m.bio || "Litecoin community member"}</p></div>)}</div></>}
        {view === "Leaderboard" && <><div className="section-heading"><div><h2>Community leaderboard</h2><p>Member directory from the LitConnect profile database</p></div></div><div className="member-grid">{members.map((m,i) => <div className="member rank" key={m.id}><span className="rank-number">#{i+1}</span><span className="avatar">{(m.username || "M").slice(0,1).toUpperCase()}</span><b>{m.username}</b><p>{m.bio || "Community member"}</p></div>)}</div></>}
        {view === "Live Chat" && <><div className="section-heading"><div><h2>General chat</h2><p>Talk with other Litecoin and LitVM community members</p></div><button className="quiet" onClick={loadChat}>Refresh</button></div><div className="chat-box">{chat.length ? chat.map(m => <div className="chat-message" key={m.id}><b>{m.username}</b><small>{new Date(m.created_at).toLocaleString()}</small><p>{m.content}</p></div>) : <div className="empty">No messages yet. Start the conversation.</div>}</div><form className="chat-form" onSubmit={sendChat}><input value={chatDraft} onChange={e => setChatDraft(e.target.value)} placeholder={session ? "Write a message..." : "Sign in to chat"} disabled={!session}/><button className="primary" disabled={!session || !chatDraft.trim()}>Send</button></form></>}
      </section>

      <aside className="rightbar"><div className="right-search"><span>⌕</span><input aria-label="Search topics" placeholder="Search LitConnect" onKeyDown={e => { if (e.key === "Enter") { const q = (e.currentTarget.value || "").trim(); const match = categories.find(t => t.toLowerCase().includes(q.toLowerCase())); if (match) { setFilter(match); setView("Discussions"); } } }}/></div><div className="rightcard trend-card"><span className="eyebrow">WHAT’S HAPPENING</span><h3>Explore the community</h3>{["Litecoin","LitVM","Builders","NFT Showcase","Discussion"].map((topic,i) => <button className="trend-item" key={topic} onClick={() => { setFilter(topic); setView("Discussions"); }}><small>Community topic · {i+1}</small><b>{topic}</b><span>Explore conversations ↗</span></button>)}</div><div className="rightcard"><span className="eyebrow">ABOUT LITCONNECT</span><h3>Connect. Discuss. Build.</h3><p>A community space for Litecoin and LitVM creators, contributors and curious minds.</p></div><small className="muted">Be respectful. Never share wallet seed phrases.</small></aside>

      {authOpen && <div className="modal-backdrop" onClick={() => setAuthOpen(false)}><div className="modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setAuthOpen(false)}>Close</button><span className="eyebrow">WELCOME TO LITCONNECT</span><h2>Join the conversation.</h2><p>Enter your email and we will send you a secure sign-in link.</p><form onSubmit={signIn}><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required/><button className="primary full" disabled={busy}>{busy ? "Sending..." : "Send magic link"}</button></form>{authMessage && <p className="form-message">{authMessage}</p>}</div></div>}
      {commentsFor && <div className="modal-backdrop" onClick={() => setCommentsFor(null)}><div className="modal comments-modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setCommentsFor(null)}>Close</button><h2>Comments</h2><div className="comment-list">{comments.filter(c => !c.parent_id).map(c => <div className="comment" key={c.id}><b>{c.username}</b><small>{new Date(c.created_at).toLocaleString()}</small><p>{c.content}</p><button type="button" className="reply-button" onClick={() => { if (!session) { setAuthOpen(true); return; } setReplyTo(c.id); setCommentDraft(""); }}>↳ Reply</button>{comments.filter(r => r.parent_id === c.id).map(r => <div className="comment-reply" key={r.id}><b>{r.username}</b><small>{new Date(r.created_at).toLocaleString()}</small><p>{r.content}</p></div>)}</div>)}</div><form className="chat-form" onSubmit={sendComment}><input value={commentDraft} onChange={e => setCommentDraft(e.target.value)} placeholder={replyTo ? "Write a reply..." : "Write a comment..."} disabled={!session}/><button className="primary" disabled={!session || !commentDraft.trim()}>{replyTo ? "Reply" : "Send"}</button></form>{replyTo && <button className="quiet cancel-reply" onClick={() => setReplyTo(null)}>Cancel reply</button>}</div></div>}
    </main>
  );
}
