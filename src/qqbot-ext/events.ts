// 事件类型定义：字段与官方文档一一对应。
// 当 SDK 内置类型滞后于文档时（例如 author.member_role 官方文档已有、
// SDK 的 GroupMessageEvent 里还没有），在这里自行声明完整类型，不改动 SDK。
// 文档：https://bot.q.qq.com/wiki/develop/api-v2/autogen/event/group_message_create.html

export interface GroupUserFull {
  id?: string;
  username?: string;
  bot?: boolean;
  member_openid?: string; // 群聊场景：群成员 OpenID
  user_openid?: string; // 单聊场景：用户 OpenID
  member_role?: "owner" | "admin" | "member"; // 群内角色
}

export interface GroupMessageFull {
  id: string;
  author: GroupUserFull;
  content: string;
  group_openid: string;
  timestamp?: string;
  mentions?: GroupUserFull[];
}

// GROUP_MEMBER_ADD / GROUP_MEMBER_REMOVE（独立 Intent：1<<24）
// 文档：https://bot.q.qq.com/wiki/develop/api-v2/autogen/event/group_member_add.html
export interface GroupMemberEvent {
  timestamp: number; // Unix 秒
  group_openid: string;
  member_openid: string;
  user_openid?: string;
}

// GROUP_JOIN_REQUEST（仅机器人是群管理员时能收到）
// 文档：https://bot.q.qq.com/wiki/develop/api-v2/autogen/event/group_join_request.html
export interface GroupJoinRequestEvent {
  group_openid: string;
  join_request_id?: string;
  member_openid?: string;
  username?: string;
  apply_at?: string;
  verify_info?: {
    method?: "verify_message" | "admin_review_qa";
    verify_message?: string;
  };
}
