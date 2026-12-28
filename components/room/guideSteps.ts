import { MODE_NAME } from "@/lib/avail";
import type { GuideStep } from "@/components/common/Guide";
import type { RoomRow } from "@/lib/room";

/** user_settings.notify에 false로 남기면 다시 안 보임 (모든 기기) */
export const HOST_GUIDE = "host_guide";
export const MEMBER_GUIDE = "member_guide";
export const CONFIRM_LABEL = "추천 일정 확인하고 확정";

/** 화면에 있는 버튼에 맞춰 안내 문구를 고름. target은 RoomFlow·RoomBoard의 data-guide */
export function hostSteps(room: Pick<RoomRow, "meet_mode">, mainLabel: string | null): GuideStep[] {
  return [
    {
      target: "mode",
      title: "온라인과 오프라인을 나눠요",
      text: room.meet_mode
        ? `이 모임은 ${MODE_NAME[room.meet_mode]}이에요. 멤버마다 온라인과 오프라인 가능일을 따로 정해 두고, 모임 방식에 맞는 쪽으로 응답해요.`
        : "이 모임은 아직 정하지 않았어요. [진행 방식 정하기]에서 골라 주세요. 정해도 이미 낸 응답은 그대로예요.",
    },
    {
      target: "recs",
      title: "일정 후보를 골라볼 수 있어요",
      text: "멤버가 응답하면 되는 날이 여기에 나와요. 날짜를 누르면 누가 되는지 보이고, [날짜별 · 시간별]로 바꿔 볼 수도 있어요.",
    },
    {
      target: "main",
      title: "일정은 방장이 확정해요",
      text: `${
        mainLabel === CONFIRM_LABEL
          ? "모두 응답했어요. 이 버튼을 눌러 날짜를 확인하고 확정하면 돼요."
          : `모두 응답하고 되는 날이 있으면 ${mainLabel ? "이 버튼이 " : ""}[${CONFIRM_LABEL}]${mainLabel ? "으로 바뀌어요." : " 버튼이 나와요."} 정한 인원이 덜 찼어도 들어온 멤버가 모두 응답했으면 추천 일정의 날짜를 눌러 확정할 수 있어요.`
      } 이미 정한 날이 있으면 추천 일정 아래 [날짜를 직접 정해서 확정하기]를 쓰세요. 두 명 이상 모이면 보여요.`,
    },
  ];
}

/** 방장이 아닌 참여자(회원 · 게스트). 이름은 화면의 버튼 그대로 */
export function memberSteps({ guest, submitted }: { guest: boolean; submitted: boolean }): GuideStep[] {
  return [
    {
      target: "answer",
      title: submitted ? "내 응답은 여기서 고쳐요" : "되는 날을 알려 주세요",
      text: submitted
        ? "되는 날이 바뀌면 [수정]을 눌러 주세요. 일정이 확정되기 전까지 고칠 수 있어요."
        : guest
          ? "[되는 날 고르기]에서 올 수 있는 날을 골라 제출해요. 일정이 확정되기 전까지 고칠 수 있어요."
          : "홈에 정해 둔 가능일이 있으면 불러오고, 없으면 바로 고를 수 있어요. 제출해야 이 모임에 반영돼요.",
    },
    {
      target: "recs",
      title: "함께 되는 날이 여기에 나와요",
      text: "멤버들이 응답하면 되는 날을 추천해 줘요. 날짜를 누르면 누가 되는지 볼 수 있어요.",
    },
    {
      target: "state",
      title: "확정은 방장이 해요",
      text: guest ? "확정되면 이 표시가 [일정 확정]으로 바뀌어요. 게스트에게는 알림이 가지 않으니 이 링크에서 확인해 주세요." : "확정되면 알림이 오고, 내 캘린더에도 모임이 들어가요.",
    },
  ];
}
