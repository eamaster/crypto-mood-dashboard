# Security policy

Report suspected vulnerabilities privately to the repository maintainer. Use GitHub's private vulnerability reporting option if available. Include the affected release, operation and a redacted description. Keep session cookies, guest recovery codes, API tokens and private portfolio data out of public issues.

If a credential is exposed, revoke it at the issuing provider immediately. Replace the deployment credential in GitHub Actions secrets or the runtime credential in Cloudflare Worker secrets, as appropriate. Review recent deployments and provider usage. Coordinate any necessary history cleanup with maintainers after rotation.

Deployment permissions and guest session behavior are documented in the [README](README.md).
