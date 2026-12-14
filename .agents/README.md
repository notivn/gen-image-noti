# .agents

Tài liệu dùng chung cho mọi AI coding agent. Điểm vào là `AGENTS.md` ở gốc repo.

| Thư mục       | Nội dung                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `specs/`      | Làm **cái gì**: `product.md` (tính năng, IA, UX), `architecture.md` (stack, dữ liệu, luồng, ADR), `roadmap.md` (giai đoạn), `open-questions.md` (chờ chủ dự án chốt) |
| `references/` | Làm **thế nào**: tóm tắt kỹ thuật đã research từ mã nguồn tham chiếu (gateway ChatGPT/Gemini, design system noti, cập nhật phiên bản, pipeline ảnh, ghép UGC)        |
| `skills/`     | Quy trình lặp lại (`SKILL.md` chuẩn Agent Skills). Claude Code dùng qua bản bọc trong `.claude/skills/`                                                              |

Quy tắc: khi code làm hành vi khác tài liệu, sửa tài liệu trong cùng commit. Tài liệu tham chiếu ghi rõ
nguồn (repo, phiên bản, ngày research); khi upstream đổi, cập nhật lại thay vì để lệch.
