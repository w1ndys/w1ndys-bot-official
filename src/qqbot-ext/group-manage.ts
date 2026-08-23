// 内置扩展层：平台已上线但官方 SDK 尚未封装的接口，统一封装在这里。
//
// 通过 bot.api（SDK 公开的通用 HTTP 网关，自动带 token、自动错误处理）直接调用，
// 属于框架层补充，不改动 SDK 本身。
//
// 文档：
//   https://bot.q.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_openid_restrict_chat_setting.post.html
//   https://bot.q.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_openid_approval_join_request_member_openid.post.html

import type { QQBot } from "@tencent-connect/qqbot-nodejs";

/** 禁言指定群成员（机器人需群管理员身份；上限 30 天；不能操作群主/管理员）。 */
export async function muteMember(
  bot: QQBot,
  groupOpenid: string,
  memberOpenid: string,
  minutes: number,
): Promise<void> {
  const expire = new Date(Date.now() + minutes * 60_000);
  await bot.api.post(`/v2/groups/${groupOpenid}/restrict_chat_setting`, {
    members: [
      {
        op: "add",
        member_openid: memberOpenid,
        mute_expire_at: expire.toISOString(),
      },
    ],
  });
}

/** 解除指定群成员的禁言。 */
export async function unmuteMember(
  bot: QQBot,
  groupOpenid: string,
  memberOpenid: string,
): Promise<void> {
  await bot.api.post(`/v2/groups/${groupOpenid}/restrict_chat_setting`, {
    members: [{ op: "del", member_openid: memberOpenid, mute_expire_at: "" }],
  });
}

/** 查询群禁言状态。 */
export function getGroupMuteState(bot: QQBot, groupOpenid: string): Promise<unknown> {
  return bot.api.get(`/v2/groups/${groupOpenid}/restrict_chat_setting`);
}

/** 审批入群申请：op=approve 通过 / decline 拒绝。 */
export async function approveJoinRequest(
  bot: QQBot,
  groupOpenid: string,
  memberOpenid: string,
  op: "approve" | "decline",
  options?: {
    joinRequestId?: string;
    rejectReason?: string;
    addToBlacklist?: boolean;
  },
): Promise<void> {
  await bot.api.post(`/v2/groups/${groupOpenid}/approval_join_request/${memberOpenid}`, {
    op,
    join_request_id: options?.joinRequestId,
    reject_reason: options?.rejectReason,
    add_to_member_blacklist: options?.addToBlacklist ?? false,
  });
}

/** 获取机器人群内状态（文档标注该接口需白名单，按需使用）。 */
export function getBotGroupState(bot: QQBot, groupOpenid: string): Promise<unknown> {
  return bot.api.get(`/v2/groups/${groupOpenid}/bot_state`);
}
