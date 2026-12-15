# LiveKit Cloud setup

Add these values to the Vercel project environment and the local `.env.local` file:

```env
LIVEKIT_URL=wss://YOUR_PROJECT.livekit.cloud
LIVEKIT_API_KEY=your_api_key
LIVEKIT_API_SECRET=your_api_secret
```

All three variables are server-only. Do not prefix them with `NEXT_PUBLIC_`, and never commit the API secret.

Create a LiveKit Cloud project at https://cloud.livekit.io/, then copy the Project URL, API Key, and API Secret from the project's settings. After adding the variables in Vercel, redeploy the application.

The application issues short-lived participant JWTs only after validating the Supabase session, approved membership, call session, and accepted participant invitation. The LiveKit API secret is used only in the Next.js server route.

The call UI uses LiveKit's React video conference components, which provide participant tiles, microphone/camera controls, device selection, screen sharing, and reconnection behavior supplied by the LiveKit client.
