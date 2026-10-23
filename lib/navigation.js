export const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/resumes", label: "My Resumes" },
  { href: "/resume-analyzer", label: "Resume Analyzer" },
  { href: "/interview-practice", label: "Interview Practice" },
  { href: "/aptitude-tests", label: "Aptitude Tests" },
  { href: "/analytics", label: "Performance Analytics" },
  { href: "/profile", label: "Profile & Settings" },
];

export function getNavItemByPath(pathname) {
  return navItems.find((item) => item.href === pathname) ?? navItems[0];
}
