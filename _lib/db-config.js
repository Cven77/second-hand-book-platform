/**
 * 数据库连接配置（兜底用）。
 *
 * 优先级：Vercel / 本地环境变量 > 本文件。
 * 之所以把免费的“可公开密钥”（Publishable key）写进仓库，是因为部署平台的
 * 环境变量在本机无法修改；Publishable / anon key 本身就是设计成随浏览器
 * 下发的公开密钥，不包含写权限以外的特权（真正的权限由数据库 RLS 策略控制），
 * 因此可以安全地出现在前端与公开仓库里。service_role / secret key 绝不能放这里。
 */
module.exports = {
  url: 'https://xcobpmkazlqzbeuakbnb.supabase.co',
  anonKey: process.env.SUPABASE_ANON_KEY_FALLBACK || 'sb_publishable_lEWfTlYpxZN7eKs37PTqeQ_3kVznk-O',
};
