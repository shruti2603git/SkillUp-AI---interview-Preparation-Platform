export const dashboardSummary = {
  isMockData: true,
  notice:
    "These numbers are sample placeholders for the layout preview. They are not real interview or aptitude results.",
  cards: [
    {
      id: "completed-interviews",
      label: "Completed interviews",
      value: "3",
      hint: "Sample count",
    },
    {
      id: "latest-interview-score",
      label: "Latest interview score",
      value: "72 / 100",
      hint: "Sample score",
    },
    {
      id: "latest-aptitude-score",
      label: "Latest aptitude score",
      value: "18 / 25",
      hint: "Sample score",
    },
    {
      id: "recent-activity",
      label: "Recent activity",
      value: "Sample aptitude test",
      hint: "Last listed action",
    },
  ],
  recentActivity: [
    "Sample: completed a mock interview for Software Engineer",
    "Sample: finished a quantitative aptitude practice set",
    "Sample: uploaded a resume file name for later use",
  ],
};

export const demoProfile = {
  displayName: "Demo Student",
  email: "demo.student@example.com",
  course: "Final Year, Computer Science",
  notice: "This profile is mock data. Real authentication is not implemented yet.",
};
