import { assignmentAnalytics as assignmentAnalyticsService } from "../../services/assignmentStore.js";

const assignmentAnalyticsTool = {
  name: "assignmentAnalytics",
  description: "View assignment completion, grading, and submission analytics.",
  category: "assignments",
  roles: ["admin"],
  async execute(params = {}, context = {}) {
    return assignmentAnalyticsService({ context, filters: params });
  },
};

export default assignmentAnalyticsTool;
export { assignmentAnalyticsTool };
