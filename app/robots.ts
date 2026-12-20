import type { MetadataRoute } from "next";

const siteUrl = "https://chaufx.ca";

// Only genuinely private/account routes stay blocked. Public conversion
// pages (/booking, /memberships, /first-ride-promotion, /drivers,
// /driver/apply, /inquiry, /referral-partners) must remain crawlable so
// Google can index them (Search Console flagged "Blocked by robots.txt",
// Dec 20, 2026).
const privateRoutes = [
  "/admin-booking", "/applications", "/blog-manager", "/bookings",
  "/customer", "/dashboard", "/delete-account", "/driver/application-form",
  "/driver/background-check", "/driver/login", "/driver/status", "/feedback",
  "/login", "/messages", "/payment-cancelled", "/payment-complete", "/ref/",
  "/reports", "/reset-password", "/settings", "/settlements", "/trips",
  "/users", "/verify-email"
];

export default function robots(): MetadataRoute.Robots {
  const publicCrawlerRule = { allow: "/", disallow: privateRoutes };

  return {
    rules: [
      { userAgent: "*", ...publicCrawlerRule },
      { userAgent: "GPTBot", ...publicCrawlerRule },
      { userAgent: "ChatGPT-User", ...publicCrawlerRule },
      { userAgent: "Google-Extended", ...publicCrawlerRule },
      { userAgent: "ClaudeBot", ...publicCrawlerRule },
      { userAgent: "PerplexityBot", ...publicCrawlerRule }
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl
  };
}
