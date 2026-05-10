import { createAssignment as createAssignmentService } from "../../services/assignmentStore.js";

const createAssignmentTool = {
  name: "createAssignment",
  description: "Create a new assignment for students or a class/group.",
  category: "assignments",
  roles: ["teacher", "admin"],
  async execute(params = {}, context = {}) {
    return createAssignmentService(params, context);
  },
};

export default createAssignmentTool;
export { createAssignmentTool };
