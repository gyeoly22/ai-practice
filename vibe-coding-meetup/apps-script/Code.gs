/**
 * 바이브코딩 첫 모임 - 신청 저장용 Google Apps Script
 *
 * 이 코드는 웹페이지가 아니라 "구글 시트" 안에 붙여 넣어 사용합니다.
 * 설정 방법은 README.md의 "신청 저장 설정하기"를 보세요.
 *
 * 하는 일: 웹페이지에서 보낸 신청(이름, 아이디어)을 시트에 한 줄씩 추가합니다.
 * 시트에 저장된 내용을 밖으로 보여 주는 기능은 없습니다(쓰기 전용).
 */

const SHEET_NAME = "신청자";
const HEADERS = ["신청 시각", "이름", "만들어 보고 싶은 것"];

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const name = String(data.name || "").trim().slice(0, 50);
    const idea = String(data.idea || "").trim().slice(0, 200);

    if (!name) {
      return reply({ ok: false, error: "이름이 비어 있어요." });
    }

    const sheet = getSheet();
    // 수식으로 해석되지 않도록 = + - @ 로 시작하는 값 앞에 ' 를 붙입니다.
    sheet.appendRow([new Date(), safe(name), safe(idea)]);

    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: "저장 중 문제가 생겼어요." });
  }
}

function getSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = book.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function safe(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
