import type { MetadataRoute } from "next";

const siteUrl = "https://chaufx.ca";

const privateRoutes = [
  "/admin-booking", "/applications", "/blog-manager", "/booking", "/bookings", "/customer", "/dashboard", "/delete-account", "/driver/application-form", "/driver/apply", "/driver/background-check", "/driver/login", "/driver/status", "/drivers", "/feedback", "/first-ride-promotion", "/inquiry", "/login", "/memberships", "/messages", "/email", "/payment-cancelled", "/payment-complete", "/ref/", "/referral-partners", "/reports", "/reset-password", "/settings", "/settlements", "/trips", "/users", "/verify-email"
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
