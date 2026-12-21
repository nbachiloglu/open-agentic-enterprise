# Module: static sites and documentation sites
Standards: WCAG 2.2 AA, Core Web Vitals. Load with `frontend-web.md` when the site has
interactive features.

- The build is reproducible from the repo (pinned generator and theme versions); the
  check is a clean build with zero warnings.
- Check links in CI (internal always; external on a schedule) and fail on broken ones.
- Every page has a unique title and description, a canonical URL and correct `lang`;
  generate `sitemap.xml` and `robots.txt`.
- Images are resized and served in modern formats with width/height set; fonts are few
  and subset. Meet Core Web Vitals on the slowest page type.
- Accessibility: heading order, alt text, link text that makes sense alone, sufficient
  contrast, skip link; run axe or Lighthouse in CI.
- Security headers from the host config: CSP, HSTS, `X-Content-Type-Options`,
  `frame-ancestors`. Third-party scripts are few and loaded with Subresource Integrity.
- No secrets in build-time environment variables that end up in the output; review the
  built files for keys before the first deploy.
- Forms and comments use a service with spam protection; no personal data collected
  without a stated purpose.
- Docs sites: versioned docs for versioned software; code samples are tested or
  extracted from tested code; every page has an owner or a last-reviewed date.
