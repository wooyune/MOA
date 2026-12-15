// Supabase 접속 정보. 공개 키(publishable)라 브라우저에 실려도 괜찮습니다.
// 다른 프로젝트를 쓰려면 .env.local(또는 Vercel 환경 변수)에서 바꿉니다.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://jdgoewuqjhichxdyukgy.supabase.co";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "sb_publishable_OgpHbmmI716HWL_s6t4ypA_342ENSKZ";
