import type { CreatePathInput } from "@/modules/paths/paths.repository";

export const APPSEC_SEED_PATH_TITLE = "Application Security";

export function buildAppSecSeedPath(learnerId: string): CreatePathInput {
  return {
    learnerId,
    title: APPSEC_SEED_PATH_TITLE,
    description:
      "From core OWASP web vulnerabilities through Burp Suite certification, bug bounties, and landing an Application Security Engineer role.",
    status: "active",
    chapters: [
      {
        key: "learn-the-attacks",
        orderIndex: 0,
        title: "Learn the attacks",
        description: "Months 0 to 3 — Build core web vulnerability instincts through hands-on labs and OWASP standards.",
        prerequisiteKeys: [],
        steps: [
          {
            orderIndex: 0,
            title: "Apprentice labs: SQL injection",
            studyBriefMarkdown:
              "Learn how untrusted input alters SQL query structure to bypass authentication, retrieve hidden rows, and extract database metadata via `UNION` queries. Focus on distinguishing data from syntax and why parameterized queries eliminate the root cause.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "SQL injection",
                url: "https://portswigger.net/web-security/sql-injection",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 1,
            title: "Apprentice labs: Authentication",
            studyBriefMarkdown:
              "Examine weaknesses in password-based login, username enumeration via response timing or error wording, and flawed multi-factor verification flows. Practice spotting subtle differences in server responses under brute-force conditions.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Authentication vulnerabilities",
                url: "https://portswigger.net/web-security/authentication",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 2,
            title: "Apprentice labs: Path traversal",
            studyBriefMarkdown:
              "Understand how web servers resolve file paths when user input controls filenames or directories. Practice canonicalization bypasses (`../`, double encoding, nested sequences) and why allowlisting or chrooted path verification stops traversal.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Path traversal",
                url: "https://portswigger.net/web-security/file-path-traversal",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 3,
            title: "Apprentice labs: OS command injection",
            studyBriefMarkdown:
              "Trace how applications pass untrusted parameters into shell commands and how shell metacharacters (`;`, `|`, `&&`, backticks) execute arbitrary commands. Focus on avoiding shell invocation altogether in favor of argument arrays.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "OS command injection",
                url: "https://portswigger.net/web-security/os-command-injection",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 4,
            title: "Apprentice labs: Business logic vulnerabilities",
            studyBriefMarkdown:
              "Explore flaws that stem from broken domain assumptions rather than syntax injection—excessive trust in client-side prices, skipped workflow steps, negative quantities, and flawed state transitions.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Business logic vulnerabilities",
                url: "https://portswigger.net/web-security/logic-flaws",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 5,
            title: "Apprentice labs: Information disclosure",
            studyBriefMarkdown:
              "Identify unintended leaks in stack traces, debug pages, source backups, HTTP headers, and version control metadata. Learn how leaked implementation details chain into higher-impact attacks.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Information disclosure vulnerabilities",
                url: "https://portswigger.net/web-security/information-disclosure",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 6,
            title: "Apprentice labs: Access control",
            studyBriefMarkdown:
              "Contrast vertical privilege escalation, horizontal IDOR, and context-dependent authorization checks. Verify how missing server-side ownership checks expose administrative functions and other users' records.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Access control vulnerabilities and privilege escalation",
                url: "https://portswigger.net/web-security/access-control",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 7,
            title: "Apprentice labs: File upload vulnerabilities",
            studyBriefMarkdown:
              "Study how insecure upload handlers allow web shells or path overwrites when servers trust `Content-Type` headers or file extensions. Learn why storing uploads outside web roots with randomized names mitigates execution risk.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "File upload vulnerabilities",
                url: "https://portswigger.net/web-security/file-upload",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 8,
            title: "Apprentice labs: SSRF",
            studyBriefMarkdown:
              "Learn how server-side request forgery coerces a backend into issuing requests to loopback services, internal networks, or cloud metadata endpoints. Focus on egress allowlists and DNS rebinding defenses.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Server-side request forgery (SSRF)",
                url: "https://portswigger.net/web-security/ssrf",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 9,
            title: "Apprentice labs: XXE injection",
            studyBriefMarkdown:
              "Understand XML DTDs and external entities that allow local file reads and SSRF when XML parsers resolve untrusted entity declarations. Focus on disabling external entities and DTD processing by default.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "XML external entity (XXE) injection",
                url: "https://portswigger.net/web-security/xxe",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 10,
            title: "Apprentice labs: XSS",
            studyBriefMarkdown:
              "Distinguish reflected, stored, and DOM-based cross-site scripting across HTML, attribute, and JavaScript contexts. Understand context-aware output encoding and how CSP provides defense-in-depth.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Cross-site scripting (XSS)",
                url: "https://portswigger.net/web-security/cross-site-scripting",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 11,
            title: "Apprentice labs: CSRF",
            studyBriefMarkdown:
              "Understand how browsers attach ambient credentials (cookies) to cross-site requests and why predictable or unvalidated state-changing endpoints are vulnerable. Review `SameSite` cookies and synchronizer tokens.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Cross-site request forgery (CSRF)",
                url: "https://portswigger.net/web-security/csrf",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 12,
            title: "Apprentice labs: Clickjacking",
            studyBriefMarkdown:
              "Learn how transparent framed overlays hijack user clicks on authenticated pages. Compare `X-Frame-Options` and CSP `frame-ancestors` directives for reliable framing protection.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Clickjacking",
                url: "https://portswigger.net/web-security/clickjacking",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 13,
            title: "Apprentice labs: CORS",
            studyBriefMarkdown:
              "Inspect how misconfigured `Access-Control-Allow-Origin` reflection, `null` origin trust, or loose regexes combined with `Access-Control-Allow-Credentials: true` let hostile sites read sensitive responses.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Cross-origin resource sharing (CORS)",
                url: "https://portswigger.net/web-security/cors",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 14,
            title: "Practitioner labs: XSS",
            studyBriefMarkdown:
              "Move beyond basic payloads into filter evasion, tag/attribute allowlist bypasses, canonical link injection, and stealing session or CSRF tokens from victim sessions.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Cross-site scripting (XSS)",
                url: "https://portswigger.net/web-security/cross-site-scripting",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 15,
            title: "Practitioner labs: CSRF",
            studyBriefMarkdown:
              "Bypass weak CSRF defenses including method-dependent validation, token-cookie decoupling, `Referer` regex flaws, and `SameSite=Lax` bypasses via top-level redirects or method overrides.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Cross-site request forgery (CSRF)",
                url: "https://portswigger.net/web-security/csrf",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 16,
            title: "Practitioner labs: DOM-based",
            studyBriefMarkdown:
              "Trace client-side sources (`location.hash`, `postMessage`, `window.name`) into dangerous sinks (`innerHTML`, `eval`, open redirects, WebSockets) and learn DOM clobbering patterns.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "DOM-based vulnerabilities",
                url: "https://portswigger.net/web-security/dom-based",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 17,
            title: "Practitioner labs: CORS",
            studyBriefMarkdown:
              "Chain CORS trust in internal subnets or subdomains with XSS on a trusted subdomain to exfiltrate authenticated data across origin boundaries.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Cross-origin resource sharing (CORS)",
                url: "https://portswigger.net/web-security/cors",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 18,
            title: "Practitioner labs: Clickjacking",
            studyBriefMarkdown:
              "Construct multi-step clickjacking overlays, prefilled form baits, and DOM-XSS chains where framing triggers actions that standard CSRF defenses alone do not prevent.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Clickjacking",
                url: "https://portswigger.net/web-security/clickjacking",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 19,
            title: "Practitioner labs: JWT",
            studyBriefMarkdown:
              "Exploit unverified signatures, `alg: none`, weak HMAC secrets, `jwk`/`jku` header injection, `kid` path traversal, and RS256-to-HS256 algorithm confusion attacks.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "JWT attacks",
                url: "https://portswigger.net/web-security/jwt",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 20,
            title: "Practitioner labs: OAuth",
            studyBriefMarkdown:
              "Analyze OAuth 2.0 grant flows to spot missing `state` CSRF protections, lax `redirect_uri` matching, authorization code interception, and account linking flaws.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "OAuth 2.0 authentication vulnerabilities",
                url: "https://portswigger.net/web-security/oauth",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 21,
            title: "Practitioner labs: Prototype pollution",
            studyBriefMarkdown:
              "Understand how recursive object merges and query parsers pollute `Object.prototype` in browsers and Node.js, and how gadgets turn polluted properties into XSS or remote code execution.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Prototype pollution",
                url: "https://portswigger.net/web-security/prototype-pollution",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 22,
            title: "Practitioner labs: Access control",
            studyBriefMarkdown:
              "Test multi-step admin workflows, HTTP method-based access rules, URL path override headers (`X-Original-URL`), and parameter-controlled role elevation.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "Access control vulnerabilities and privilege escalation",
                url: "https://portswigger.net/web-security/access-control",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 23,
            title: "Read OWASP Top 10:2025 and its cheat sheets",
            studyBriefMarkdown:
              "Map the individual vulnerabilities from your lab work onto the OWASP Top 10:2025 risk taxonomy and bookmark the corresponding OWASP Cheat Sheet prevention patterns for code review.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "OWASP Top 10:2025",
                url: "https://owasp.org/Top10/2025/",
                kind: "docs",
              },
              {
                orderIndex: 1,
                title: "OWASP Cheat Sheet Series",
                url: "https://cheatsheetseries.owasp.org/",
                kind: "docs",
              },
            ],
          },
          {
            orderIndex: 24,
            title: "Run OWASP Juice Shop",
            studyBriefMarkdown:
              "Spin up OWASP Juice Shop locally behind Burp Proxy and solve challenges across injection, broken access control, and client-side tampering without step-by-step lab hints.",
            xp: 50,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "OWASP Juice Shop",
                url: "https://owasp.org/www-project-juice-shop/",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 25,
            title: "Audit one app you own against ASVS and write it up",
            studyBriefMarkdown:
              "Pick a real web application you wrote, evaluate its authentication, session management, access control, and validation controls against OWASP ASVS Level 2, and document concrete findings with remediation diffs.",
            xp: 100,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "OWASP ASVS",
                url: "https://owasp.org/www-project-application-security-verification-standard/",
                kind: "docs",
              },
            ],
          },
          {
            orderIndex: 26,
            title: "Go to an OWASP Porto or Lisboa meetup",
            studyBriefMarkdown:
              "Attend a local OWASP chapter session, meet practicing AppSec engineers, and ask how their teams structure code reviews, tooling, and hiring.",
            xp: 25,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "OWASP Lisboa chapter",
                url: "https://www.meetup.com/owasp-lisboa-chapter/",
                kind: "community",
              },
              {
                orderIndex: 1,
                title: "OWASP Porto events 2026",
                url: "https://owasp-porto.github.io/event-archive/2026.html",
                kind: "community",
              },
            ],
          },
          {
            orderIndex: 27,
            title: "Tell your manager you want security work",
            studyBriefMarkdown:
              "Have an explicit career conversation with your manager expressing interest in taking on security reviews, dependency triage, and hardening tasks as part of your quarterly goals.",
            xp: 25,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
      {
        key: "prove-it",
        orderIndex: 1,
        title: "Prove it",
        description: "Months 3 to 6 — Validate practical skill through BSCP certification, bug bounties, write-ups, and Semgrep rules.",
        prerequisiteKeys: ["learn-the-attacks"],
        steps: [
          {
            orderIndex: 0,
            title: "Finish the remaining Practitioner labs",
            studyBriefMarkdown:
              "Close out the remaining PortSwigger Practitioner topics—including SSRF, XXE, SSTI, HTTP request smuggling, web cache poisoning, race conditions, and insecure deserialization—until exploitation is fluent.",
            xp: 100,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "Web Security Academy: all topics and labs",
                url: "https://portswigger.net/web-security/all-topics",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 1,
            title: "Do the mystery labs",
            studyBriefMarkdown:
              "Practice diagnosing unknown vulnerability classes under time pressure without topic labels—building the black-box triage methodology required for the BSCP exam and real targets.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 2,
            title: "Buy Burp Suite Professional",
            studyBriefMarkdown:
              "License Burp Suite Professional and get comfortable with Collaborator, Intruder without throttling, active scanning, and BApp extensions used in daily AppSec testing.",
            xp: 25,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "Burp Suite Professional",
                url: "https://portswigger.net/burp/pro",
                kind: "tool",
              },
            ],
          },
          {
            orderIndex: 3,
            title: "Pass the BSCP exam",
            studyBriefMarkdown:
              "Complete the 4-hour hands-on Burp Suite Certified Practitioner exam by chaining foothold, privilege escalation, and file read across two realistic web applications.",
            xp: 250,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "Burp Suite Certified Practitioner",
                url: "https://portswigger.net/web-security/certification",
                kind: "certification",
              },
              {
                orderIndex: 1,
                title: "How the BSCP exam works",
                url: "https://portswigger.net/web-security/certification/how-it-works",
                kind: "docs",
              },
            ],
          },
          {
            orderIndex: 4,
            title: "Open Intigriti and YesWeHack accounts and pick one small in-scope program",
            studyBriefMarkdown:
              "Create researcher accounts, read scope rules and safe-harbor policies carefully, and choose one focused web application scope to study deeply rather than spraying automated scans.",
            xp: 25,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "Intigriti",
                url: "https://www.intigriti.com/",
                kind: "platform",
              },
              {
                orderIndex: 1,
                title: "YesWeHack",
                url: "https://www.yeswehack.com/",
                kind: "platform",
              },
            ],
          },
          {
            orderIndex: 5,
            title: "Submit your first bug bounty report",
            studyBriefMarkdown:
              "Write a clear, reproducible vulnerability report with exact HTTP requests, minimal proof-of-concept, realistic business impact, and concrete remediation advice.",
            xp: 250,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 6,
            title: "Publish write-up #1",
            studyBriefMarkdown:
              "Publish a clear technical write-up of a disclosed bug, ASVS audit, or lab technique—explaining the root cause, detection signal, and clean engineering fix.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 7,
            title: "Publish write-up #2",
            studyBriefMarkdown:
              "Write and publish a second deep-dive post demonstrating both offensive understanding and pragmatic defensive engineering.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 8,
            title: "Write your first Semgrep rules for React and Node patterns",
            studyBriefMarkdown:
              "Author custom Semgrep pattern and taint-mode rules that catch real footguns (such as unsafe `dangerouslySetInnerHTML`, SQL string interpolation, or SSRF sinks) with test cases and low false-positive rates.",
            xp: 100,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "Semgrep taint mode",
                url: "https://semgrep.dev/docs/writing-rules/data-flow/taint-mode",
                kind: "docs",
              },
            ],
          },
        ],
      },
      {
        key: "get-the-title",
        orderIndex: 2,
        title: "Get the title",
        description: "Months 6 to 12 — Apply AppSec engineering at work and transition into a dedicated security role.",
        prerequisiteKeys: ["prove-it"],
        steps: [
          {
            orderIndex: 0,
            title: "Pick up Python or Java for code review",
            studyBriefMarkdown:
              "Build enough fluency reading Python (Django/FastAPI) or Java (Spring) to trace HTTP request routing, ORM queries, deserialization boundaries, and auth middleware during security reviews.",
            xp: 100,
            completionMode: "quiz",
            resources: [],
          },
          {
            orderIndex: 1,
            title: "Threat-model one real feature at work",
            studyBriefMarkdown:
              "Facilitate a lightweight STRIDE threat model on an upcoming feature—diagramming trust boundaries, data flows, top abuse cases, and prioritized mitigations engineers actually adopt.",
            xp: 100,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 2,
            title: "Learn AWS basics and finish flAWS",
            studyBriefMarkdown:
              "Understand IAM policies, S3 bucket permissions, STS temporary credentials, IMDSv2, and VPC boundaries by completing the flAWS challenges and mapping each misconfiguration to least-privilege fixes.",
            xp: 100,
            completionMode: "quiz",
            resources: [
              {
                orderIndex: 0,
                title: "flAWS",
                url: "https://flaws.cloud/",
                kind: "lab",
              },
            ],
          },
          {
            orderIndex: 3,
            title: "Run dependency triage at work",
            studyBriefMarkdown:
              "Own a cycle of SCA/Dependabot alert triage: separate reachable, exploitable CVEs from noise, prioritize upgrades by exposure, and document risk-based decisions.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 4,
            title: "Roll out a CSP at work",
            studyBriefMarkdown:
              "Deploy a Content-Security-Policy starting in `Report-Only` mode, analyze violation telemetry to tighten directives (avoiding `unsafe-inline` where possible), and promote it to enforcement without breaking production.",
            xp: 100,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 5,
            title: "Do an auth review at work",
            studyBriefMarkdown:
              "Review a production authentication or authorization flow end-to-end—covering session lifecycle, cookie flags, token validation, privilege checks, and rate limiting—and land the resulting improvements.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 6,
            title: "Apply to the matching AppSec roles",
            studyBriefMarkdown:
              "Tailor your CV around shipped security impact (BSCP, write-ups, Semgrep rules, CSP rollout, auth reviews) and apply to Product Security and Application Security Engineer roles.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 7,
            title: "Ask for an internal AppSec or platform security opening",
            studyBriefMarkdown:
              "Pitch a formal internal transfer or hybrid security champion allocation backed by the concrete reviews, threat models, and hardening work you delivered.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
      {
        key: "if-still-blocked",
        orderIndex: 3,
        title: "If still blocked",
        description: "Months 12 to 15 — Expand the search surface and deepen offensive and cloud credentials.",
        prerequisiteKeys: ["get-the-title"],
        steps: [
          {
            orderIndex: 0,
            title: "Widen the search to DevSecOps, product security consultancies and remote EU roles",
            studyBriefMarkdown:
              "Broaden your pipeline to include AppSec consultancies, CI/CD security engineering, and EU-remote product security teams where software engineering depth is prized.",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            orderIndex: 1,
            title: "Earn the HTB CWES",
            studyBriefMarkdown:
              "Complete Hack The Box's Certified Web Exploitation Specialist practical exam and professional report to demonstrate advanced black-box and white-box web assessment depth.",
            xp: 250,
            completionMode: "manual",
            resources: [
              {
                orderIndex: 0,
                title: "HTB Certified Web Exploitation Specialist",
                url: "https://academy.hackthebox.com/preview/certifications/htb-certified-web-exploitation-specialist",
                kind: "certification",
              },
            ],
          },
          {
            orderIndex: 2,
            title: "Revisit cloud security",
            studyBriefMarkdown:
              "Deepen practical cloud security across AWS/Kubernetes: IAM privilege escalation paths, secrets management, workload identity, container hardening, and infrastructure-as-code scanning.",
            xp: 50,
            completionMode: "quiz",
            resources: [],
          },
        ],
      },
    ],
  };
}
