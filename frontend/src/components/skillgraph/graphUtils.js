import dagre from "@dagrejs/dagre";

export const DEFAULT_TRACK_ID = "10000000-0000-0000-0000-000000000001";

const hasStatus = (status, allowed) => allowed.includes(status.toUpperCase());

export const isMastered = (status) => hasStatus(status, ["COMPLETED", "MASTERED"]);

export const isUnlocked = (status) =>
  hasStatus(status, ["UNLOCKED", "AVAILABLE", "IN_PROGRESS"]);

export const isLocked = (status) => hasStatus(status, ["LOCKED"]);

export function getStatusCounts(nodes) {
  return {
    mastered: nodes.filter((node) => isMastered(node.status)).length,
    unlocked: nodes.filter((node) => isUnlocked(node.status)).length,
  };
}

const NODE_WIDTH = 236;
const NODE_HEIGHT = 80;
const GAP_X = 72;
const GAP_Y = 22;
const LANE_GAP = 44;
const PADDING = 60;

// Lets Dagre arrange one category's skills from left to right.
function createLaneGraph(laneNodes, edges) {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: "LR", nodesep: GAP_Y, ranksep: GAP_X });
  graph.setDefaultEdgeLabel(() => ({}));

  laneNodes.forEach((node) =>
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
  );

  // Only keep arrows whose two skills are both in this category.
  edges.forEach(({ prerequisiteSkillId: from, dependentSkillId: to }) => {
    if (graph.hasNode(from) && graph.hasNode(to)) graph.setEdge(from, to);
  });

  dagre.layout(graph);
  return graph;
}

// Each category is a horizontal lane, placed one below the other.
export function calculateCategoryLayout(nodes, edges) {
  const categories = [...new Set(nodes.map((node) => node.categoryName))];
  const positions = [];
  let laneTop = PADDING;

  categories.forEach((category) => {
    const laneNodes = nodes
      .filter((node) => node.categoryName === category)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const graph = createLaneGraph(laneNodes, edges);

    laneNodes.forEach(({ id }) => {
      // Dagre gives the centre of a box; React Flow needs its top-left corner.
      const { x, y } = graph.node(id);
      positions.push({
        id,
        x: PADDING + x - NODE_WIDTH / 2,
        y: laneTop + y - NODE_HEIGHT / 2,
      });
    });

    laneTop += graph.graph().height + GAP_Y + LANE_GAP;
  });

  return positions;
}