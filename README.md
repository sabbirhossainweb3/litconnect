# LitConnect

Connect. Discuss. Build. Support.

Public community for Litecoin supporters and LitVM builders. Browsing is public; posting, likes, comments and General chat require email magic-link sign-in. Wallet connection is optional.

## Environment
Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel. Never expose a Supabase service-role key in browser code.

## Local development
npm install && npm run dev

Uses Supabase Auth and the public tables profiles, posts, comments, post_likes, chat_rooms and chat_messages with row-level security.