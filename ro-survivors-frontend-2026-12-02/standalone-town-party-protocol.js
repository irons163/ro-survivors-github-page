import {validPeerId} from "./standalone-town-protocol.js";
import {validRoomCode} from "./standalone-party-protocol.js";

export const TOWN_INVITE_LIFETIME = 60000;

// Identity and recipient are authenticated by the encrypted inbox envelope.
// No profile, credentials, executable text or server address crosses this channel.
export function validTownPartyMessage(value) {
  if (!value || !validPeerId(value.inviteId)) return null;
  if (value.type === "invite" && validRoomCode(value.code) && Number.isSafeInteger(value.expiresAt)) {
    return {type:"invite", inviteId:value.inviteId, code:value.code, expiresAt:value.expiresAt};
  }
  if (value.type === "reply" && ["accepted","declined","busy","expired","unavailable"].includes(value.status)) {
    return {type:"reply", inviteId:value.inviteId, status:value.status};
  }
  return null;
}
