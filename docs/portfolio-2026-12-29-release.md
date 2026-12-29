# Portfolio candidate: 2026-12-29

Base: `fc98c25`. Public portfolio only; no edits to deployment-console, backend services, credentials, certificate assets, Mazon HaOsher, deployment or backup configuration. This is a follow-on to the earlier portfolio100 register, not a re-count.

## Distinct implemented improvements

### Career and credentials (11)
1. Career search includes company, role, period and responsibility text.
2. Career chronology can be reversed without losing the selected employer.
3. Career filters reset together and show an actionable no-match state.
4. Expanding currently visible entries preserves hidden entries' prior expansion.
5. Expanding with no results is disabled rather than misleading.
6. Career downloads now include both existing editable Word files beside the PDFs.
7. Credential search combines name, issuer and date.
8. Issuer and independent external-verification filters combine with credential search.
9. Credential chronology sorts deterministically without browser-dependent date parsing.
10. Credentials report result counts and provide reset/empty states; issuer-link availability is explicitly distinguished from PDF evidence.
11. Broken credential modal image falls back to its existing PDF; measured image dimensions reserve layout.

### Recruiter and résumé (8)
12. Shared role URLs preselect only validated known role identifiers.
13. Copy canonical role link with readable fallback when clipboard is denied.
14. Relevance-first and alphabetical evidence ordering, independent of other filters.
15. Brief exports include the public source anchor for each evidence item.
16. Download brief as Markdown.
17. Programmatic download anchors are attached before click and removed afterward.
18. Evidence links use distinct accessible names to avoid ambiguity for screen reader users.
19. Résumé image fallback, direct PDF view in a separate tab, and measured preview dimensions.

### Troubleshooting and project discovery (7)
20. New synthetic DNS incident, with targeted reversible remedy and explanatory feedback.
21. New synthetic TLS certificate incident.
22. New synthetic storage alert investigation.
23. Completed scenarios are identified in the case selector.
24. Advancing after success skips already-completed scenarios.
25. All-completed state explains how to practice again and hides misleading next action.
26. Projects can be filtered by public experience versus private runtime; four non-Mazon projects have expandable, factual purpose/evidence/access notes.

### Contact, navigation, SEO (9)
27. Contact form gives contextual message suggestions for the selected enquiry topic.
28. Download contact preview as a local text file without submitting or saving it to a server.
29. Sanitize pasted control characters from draft subjects.
30. Encode lone UTF-16 surrogates without breaking draft preparation.
31. Close overlapping appearance panel before opening Search.
32. Direct hash links scroll to the React-rendered section even on initial load.
33. Footer includes direct lab, method and FAQ access, visible touch targets and a meaningful home label.
34. Unknown route updates/restores the existing robots meta directive, avoiding conflicting duplicate directives.
35. Search ignores editor-focused shortcut events and repeated/composing/modified keydown events.

### Search and keyboard accessibility (4)
36. Search restores focus to its opener when dismissed.
37. Selecting a section updates browser history and focuses the section after the dialog closes.
38. Search synonyms cover recruiter, role, credential, project, CV and language terms.
39. Search input has an explicit accessible label.
40. The project filter AI button now meets the 44px minimum, after an actual Chrome geometry check caught a 42px target.

Counts describe separate behaviors, not test cases or cosmetic variants. Related controls are grouped under one number. Total: **40 implemented improvements** on this candidate; **60 planned target slots remain unimplemented**, not claimed complete.

## Verification

New component/integration tests cover career filtering/expansion, actual résumé paths, credential filter/sort/preview fallbacks, validated role URLs and clipboard fallback, export source anchors, new incident workflows and completion progression, local enquiry suggestions, robots directive cleanup, project private-runtime boundaries and keyboard shortcut/focus restoration. Existing tests remain unchanged except the real-browser compact-control audit now expects the new legitimate action counts.

Browser baseline: production public page loaded in the cloud browser with all eleven major sections and existing interactive controls, and HTTP 200. The default Chromium wrapper lacked a binary; a pinned Chromium 158 executable provided by the parallel terminal task enabled local browser verification. The candidate's first scan exposed a 2px issuer-select overflow at 320px and an undersized 42px AI filter. Both were corrected. A subsequent independent scan covered 320, 375, 390, 393, 768 and 1440px in light and dark modes: no document horizontal overflow or undersized initial interactive target in the main/footer was observed. The detailed responsive interaction audit is a separate gate. No claim of physical iPhone verification, production deployment, accessibility conformance, or Core Web Vitals improvement.

Final full suite: 92/92 Vitest tests (76 inherited, 16 new), TypeScript no-emit, Vite production build, static portfolio checks, dashboard demo and production fixture checks (including 100 existing Operations Insights acceptance points), and whitespace validation passed.
