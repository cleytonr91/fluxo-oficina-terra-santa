import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_CHECKLIST_DRIVE_ENABLED: String([
      process.env.CHECKLIST_GOOGLE_CLIENT_ID, process.env.CHECKLIST_GOOGLE_CLIENT_SECRET,
      process.env.CHECKLIST_GOOGLE_REFRESH_TOKEN, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    ].every(Boolean)),
  },
};

export default nextConfig;
