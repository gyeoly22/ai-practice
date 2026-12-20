// 모임 날짜 (여기만 바꾸면 카운트다운이 따라 바뀝니다)
const MEETUP_DATE = new Date("2026-12-20T14:00:00+09:00");

// 신청을 저장할 구글 Apps Script 웹 앱 주소
// README.md의 "신청 저장 설정하기"를 따라 배포한 뒤, 받은 주소를 따옴표 안에 붙여 넣으세요.
// 예: "https://script.google.com/macros/s/XXXX/exec"
const SIGNUP_ENDPOINT = "";

// 1) D-day 카운트다운 표시
function updateCountdown() {
  const el = document.getElementById("countdown");
  const diff = MEETUP_DATE - new Date();

  if (diff <= 0) {
    el.textContent = "모임이 시작되었어요! 🎉";
    return;
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  el.textContent = `모임까지 D-${days} · ${hours}시간 남았어요`;
}
updateCountdown();
setInterval(updateCountdown, 60 * 1000);

// 2) 참가 신청 폼: 구글 시트에 저장
const form = document.getElementById("signup-form");
const message = document.getElementById("form-message");
const submitButton = form.querySelector("button[type=submit]");

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = form.elements.namedItem("name").value.trim();
  const idea = form.elements.namedItem("idea").value.trim();

  if (!SIGNUP_ENDPOINT) {
    showMessage("아직 신청 저장이 설정되지 않았어요. (js/main.js의 SIGNUP_ENDPOINT)", true);
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "보내는 중…";
  showMessage("");

  try {
    // text/plain으로 보내면 구글 Apps Script가 브라우저 보안 검사(CORS)를 문제없이 통과합니다.
    const response = await fetch(SIGNUP_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ name, idea }),
    });
    const result = await response.json();

    if (!result.ok) throw new Error(result.error || "저장 실패");

    showMessage(`${name}님, 신청이 접수되었어요! 곧 안내드릴게요.`);
    form.reset();
  } catch (error) {
    showMessage("신청을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", true);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "신청하기";
  }
});
