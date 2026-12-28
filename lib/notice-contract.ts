export const noticeOriginalLimit = 15_000_000;
export const noticeUploadLimit = 4_000_000;
export const noticeMaxSide = 1600;
export const noticeTextLimit = 8000;

export const pdfNoticeMessage = "Upload a photo or screenshot of page 1 (PDF multi-page not yet supported).";
export const sampleNoticePath = "/samples/school-notice.png";
export const sampleNoticeText = `St. Mary's School
Office of the Principal
Term 2 Circular

Dear parents and guardians,
Please note the following Term 2 reminders.

Term 2 fee
Pay ₹500 by Friday.

Science project
Submit your project on Monday.

Sports uniform
Sports uniform is compulsory on Wednesday.

Parent-teacher meeting
Attend the PTM on Saturday at 10 AM.

School Office
Sample circular for the Pucca demo`;

export type VisionResult = { extracted_text: string; vision_ms: number };
