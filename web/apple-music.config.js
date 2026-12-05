// Apple Music 接入配置。developerToken 留空时，只播放 iTunes 30 秒试听，其它功能不受影响。
// developerToken：用 .p8 私钥签发的 JWT（ES256，最长 180 天）。可用 tools/make-token.mjs 在本机生成。
// 注意：.p8 私钥不要放进这个目录，也不要随应用分发。
window.BLUEM_APPLE_MUSIC = {
  developerToken: '',
  storefront: '',   // 留空则使用登录账号所在地区，例如 'cn' / 'jp' / 'us'
  appName: 'BLUEM'
};
