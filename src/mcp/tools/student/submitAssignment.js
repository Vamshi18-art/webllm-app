import { submitAssignment as submitAssignmentService } from "../../services/assignmentStore.js";

const submitAssignmentTool = {
  name: "submitAssignment",
  description: "Submit an assignment response for the active student.",
  category: "assignments",
  roles: ["student", "teacher", "admin"],
  async execute(params = {}, context = {}) {
    return submitAssignmentService(params, context);
  },
};

export default submitAssignmentTool;
export { submitAssignmentTool };
