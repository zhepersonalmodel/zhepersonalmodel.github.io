/* ============================================================
   成长日志（Growth Journal）配置
   ------------------------------------------------------------
   填入你的 Supabase 项目信息后，成长日志模块才会真正可用。
   获取方式：
     1. 注册 https://supabase.com 并新建 Project
     2. 运行根目录下 supabase-setup.sql（SQL Editor 中粘贴执行）
     3. Project Settings → API → 复制 Project URL 与 anon public key
     4. 在 Authentication → Providers → Email 创建作者账号后，
        关闭 "Enable signups"，确保只有作者能登录管理
   未填写时，页面会显示配置引导，不会生成虚假数据。
   ============================================================ */
window.JOURNAL_CONFIG = {
  supabaseUrl: 'https://ntffoflgfihnixfukavn.supabase.co',   // 项目地址（不要带 /rest/v1/）
  supabaseAnonKey: 'sb_publishable_Bxwo89JuhDXuPwKAgc9a7g_LIUCHiFy',   // Publishable key（可公开）
  ownerEmailHint: '24115578g@connect.polyu.hk'     // 作者登录邮箱提示，仅展示用，可不填
};
