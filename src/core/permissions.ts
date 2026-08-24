// 群内权限判定：统一收口，避免各处判断逻辑漂移。
// 依据官方文档 User.member_role：member=普通成员, admin=管理员, owner=群主。

/** 群内角色是否为管理员（群主 owner 或管理员 admin）。缺失时按普通成员处理——宁可拒绝，不可放行。 */
export function isGroupAdmin(role: string | undefined): boolean {
  return role === "admin" || role === "owner";
}
