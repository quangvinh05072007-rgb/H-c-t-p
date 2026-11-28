# SmartExam — Learning & Teaching Studio (phase 1)
## Decisions
- Student navigation: Hôm nay / Học & luyện / Thi thử / Lớp học / Tiến bộ. Subnavigation exposes Chuyên đề, Luyện nhanh, Sổ lỗi sai. Results links preserve Hồ sơ, Câu cần ôn, Phản hồi điểm.
- Teacher navigation: Tổng quan / Lớp học / Xưởng đề / Đánh giá / Báo cáo. Assessment Hub consumes existing authorized assignment API, filters actual data and links to existing grade view. Appeals route points to existing appeals component; no API or schema changed. Older hash routes stay supported.
- Keep class-level tabs and exam/authoring focus canvases; avoid a wholesale rewrite. Consolidate duplicated student dashboard into StudentHome (move active implementation, remove competing copy).
- Student teal and teacher indigo, common math signature, accessible action shortcuts, responsive grids. New styles scoped to role experience; decorative SVG not student data.
## Acceptance
- Run typecheck, core/frontend tests and build in CI.
- Independently check 1440/768/390 px light and dark, keyboard navigation, all new links, assessment filters, empty and failed API state, legacy hash aliases, and existing exam/authoring focus. Verify with actual class data in isolated DB.
- No claim of browser verification until executed. Phase 2 should refine class workspace, self-study, exam studio, accessibility and reduce legacy CSS.
