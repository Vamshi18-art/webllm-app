import { listAssignments } from "../../services/assignmentStore.js";

const getAssignmentsTool = {
  name: "getAssignments",
  description: "Fetch assignments for the active student or filtered assignments for teachers/admins.",
  category: "assignments",
  roles: ["student", "teacher", "admin"],
  async execute(params = {}, context = {}) {
    return listAssignments({ filters: params, context });
  },
};

export default getAssignmentsTool;
export { getAssignmentsTool };
