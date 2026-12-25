# Portfolio upgrade 100 — candidate register

Base: e912725cb220ec2602ffe11cf527c4313289a998. Scope: osher.cc public portfolio. Excludes the previous 14-point upgrade as separate credit, Mazon HaOsher source, private deployment-console HTML/JS/CSS, infrastructure, credentials and pricing. A check mark below means a new acceptance point is implemented in the isolated candidate, not deployed or independently browser-certified. OPEN items are explicitly unfinished.

## Recruiter role explorer (RecruiterExplorer.tsx)
1. [x] Add a dedicated recruiter workspace anchored at role-fit.
2. [x] Offer a Tier 2 technical support evidence track.
3. [x] Offer an IT / infrastructure evidence track.
4. [x] Offer an application support evidence track.
5. [x] Offer a QA / technical quality evidence track.
6. [x] Explain each role's relevant professional focus.
7. [x] Show selection through pressed-state buttons, not color alone.
8. [x] Update visible recommendations without reloading.
9. [x] Make clear that this is not an automated candidate rating.
10. [x] Link selected role to full experience.
11. [x] Show role relevance on individual evidence cards.
12. [x] Include a role-only filter.
13. [x] Keep general evidence available even when a role is selected.
14. [x] Add evidence area categories independent of role.
15. [x] Provide role controls on narrow screens without horizontal layout pressure.

## Evidence discovery (RecruiterExplorer.tsx / portfolio-explorer.css)
16. [x] Add 12 fact-based evidence cards tied to public career or credential records.
17. [x] Distinguish career evidence from explicitly synthetic lab examples.
18. [x] Include source section links on every card.
19. [x] Include concise tools and skills on each card.
20. [x] Search the evidence titles.
21. [x] Search the evidence description text.
22. [x] Search the named tools and technologies.
23. [x] Support multi-word, case-insensitive searches.
24. [x] Combine search, role and evidence-area filters.
25. [x] Display total and matching item counts.
26. [x] Announce changing counts to assistive technologies.
27. [x] Provide a clear no-matches state.
28. [x] Reset all discovery filters in one action.
29. [x] Bookmark relevant evidence with explicit toggle buttons.
30. [x] Indicate saved state programmatically.

## Recruiter briefing pack (RecruiterExplorer.tsx)
31. [x] Add a saved-only view.
32. [x] Keep the saved-item count visible.
33. [x] Preserve selected bookmarks while switching role or search.
34. [x] Assemble text brief from relevant role evidence by default.
35. [x] Assemble custom text brief from explicit bookmarks.
36. [x] Expose a plain-text preview before export.
37. [x] Copy brief through an explicit browser action.
38. [x] Confirm successful copy or offer a fallback when unavailable.
39. [x] Export the generated brief as a text file with role names in filenames.
40. [x] Add a print action and print-specific styles with interactive controls removed.
41. [x] Add a clear-bookmarks action restoring suggested evidence.
42. [x] Keep selections and generated text in-page without a server endpoint.

## Project discovery (SelectedWork.tsx / selected-work.css)
43. [x] Add independent project listing categories: Web, Infrastructure and AI.
44. [x] Add switchable all-project view.
45. [x] Search project names.
46. [x] Search technology keywords.
47. [x] Combine project category with multi-word search.
48. [x] Show project result counts.
49. [x] Provide no-projects empty state.
50. [x] Clear project category and query together.
51. [x] Retain original project details and safe source links under filtering.
52. [x] Keep public/private project distinction across filtered states.

## Incident lab learning controls (TroubleshootingLab.tsx)
53. [x] Track reviewed evidence steps for the current incident.
54. [x] Show step number and reviewed count.
55. [x] Mark reviewed steps without relying on color alone.
56. [x] Add previous-evidence navigation.
57. [x] Disable answer selection until all evidence has been reviewed.
58. [x] Explain why answer choices are disabled.
59. [x] Add a toggleable decision hint.
60. [x] Count attempts during the current run.
61. [x] Record completed scenarios only on correct decisions.
62. [x] Avoid double-counting repeated correct answers.
63. [x] Present completion progress across all scenarios.
64. [x] Advance directly from a solved scenario to the next.
65. [x] Reset all lab progress explicitly.
66. [x] Reset current investigation state when changing scenarios.

## Contact composer (Index.tsx)
67. [x] Introduce enquiry categories for recruitment, project, feedback and other.
68. [x] Use the chosen enquiry category in the email subject.
69. [x] Add local draft preview before opening email software.
70. [x] Show draft subject and message body.
71. [x] Distinguish preview from sent communication.
72. [x] Copy the full prepared draft independently of mailto.
73. [x] Offer plain selection fallback when clipboard is unavailable.
74. [x] Invalidate stale preview when input or enquiry topic changes.
75. [x] Clear form contents, subject, preview, validation and status together.
76. [x] Explicitly describe the local-only contact draft data handling.
77. [x] Prevent mobile input zoom with 16px contact input text and responsive actions.

## Career, working process and FAQ (Experience.tsx / PortfolioMethod.tsx)
78. [x] Filter career entries by employer.
79. [x] Show resulting role count.
80. [x] Expand all visible career entries.
81. [x] Collapse all career entries.
82. [x] Open the most recent Tier 2 role initially.
83. [x] Add a four-stage interactive working-method section.
84. [x] Display an expected tangible output for every selected method stage.
85. [x] Add expandable recruiter questions on scope, facts, résumé, source and privacy.
86. [x] Add a method-to-lab link for practical demonstration.

## Navigation, presentation and recovery
87. [x] Add Role Fit to the primary navigation and section search.
88. [x] Add working-method and recruiter FAQ commands.
89. [x] Highlight current main navigation section using aria-current.
90. [x] Close the header menu or appearance panel on outside interaction.
91. [x] Add a scroll-dependent back-to-top link with safe-area spacing.
92. [x] Broaden the intermediate responsive header breakpoint for new navigation items.
93. [x] Add larger-text, stronger-contrast and reduced-motion preferences independently of operating-system theme; persist only display settings and support reset.
94. [x] Add canonical portfolio sharing using native share or clipboard fallback.
95. [x] Modernize unknown-route recovery with direct public section links and client-side noindex.
96. [x] Add improved mobile safe-area metadata, browser theme colors, social-image alternative descriptions, accurate structured role metadata and a no-JavaScript résumé/contact fallback.

## Verification backlog (deliberately not claimed)
97. [ ] Run a visual responsive check on actual Safari (iPhone) and Chrome viewports, including high-contrast and enlarged-text modes.
98. [ ] Run independent keyboard-only and screen reader testing of all new controls and dialogs; remediate any issues found.
99. [ ] Measure production Core Web Vitals and contrast ratios, establish an evidence-based performance/accessibility baseline, and improve any measured regressions.
100. [ ] Run GitHub CI on the exact candidate and perform one staged deployment with verified page behavior and documented rollback, only when authorized.

## Verification record
Candidate tests include the recruiter role and compound filters, bookmarking, brief copy/fallback/print, project filters, career filter and expansion, lab evidence gate and progress, method/FAQ interaction, 404 recovery, local contact preview/reset, display preferences and public link copy. Existing regression tests remain preserved. Actual execution status will be recorded alongside the candidate patch. The live site is unchanged.

Executed locally on this candidate: 75/75 Vitest tests (58 inherited + 17 added), TypeScript no-emit, static-site validation, dashboard demo and production-entry fixture checks, Vite production build, and whitespace diff check passed. Playwright's Chromium executable is absent, so actual browser visual, keyboard and screen reader checks remain open. No GitHub CI or release was triggered.
