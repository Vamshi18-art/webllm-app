import { evaluateAssignment as evaluateAssignmentService } from "../../services/assignmentStore.js";

const evaluateAssignmentTool = {
  name: "evaluateAssignment",
  description: "Grade a student submission and save marks with feedback.",
  category: "assignments",
  roles: ["teacher", "admin"],
  async execute(params = {}, context = {}) {
    return evaluateAssignmentService(params, context);
  },
};

export default evaluateAssignmentTool;
export { evaluateAssignmentTool };
