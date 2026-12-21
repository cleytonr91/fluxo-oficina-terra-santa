import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_CHECKLIST_DRIVE_ENABLED: String([
      process.env.CHECKLIST_GOOGLE_CLIENT_ID, process.env.CHECKLIST_GOOGLE_CLIENT_SECRET,
      process.env.CHECKLIST_GOOGLE_REFRESH_TOKEN, process.env.FIREBASE_ADMIN_PROJECT_ID,
      process.env.FIREBASE_ADMIN_CLIENT_EMAIL, process.env.FIREBASE_ADMIN_PRIVATE_KEY,
    ].every(Boolean)),
  },
};

export default nextConfig;
