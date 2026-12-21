import client from "./client";

export const getMyTickets = () => client.get("/tickets/my");
export const getAllTickets = (params) => client.get("/tickets", { params });
export const getAtRiskTickets = (params) => client.get("/tickets", { params: { ...params, view: "at-risk" } });
export const getTicketById = (id) => client.get(`/tickets/${id}`);

export const createTicket = (data) =>
  client.post("/tickets", data, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const updateTicketStatus = (id, status, extra = {}) =>
  client.patch(`/tickets/${id}/status`, { status, ...extra });

export const updateTicketPriority = (id, priority) =>
  client.patch(`/tickets/${id}/priority`, { priority });

export const assignTicket = (id, assignedToId, extra = {}) =>
  client.post(`/tickets/${id}/assign`, { mode: "manual", assignedToId, ...extra });

export const autoAssignTicket = (id, extra = {}) =>
  client.post(`/tickets/${id}/assign`, { mode: "auto", ...extra });

export const updateDueDate = (id, dueDate) =>
  client.patch(`/tickets/${id}/due-date`, { dueDate });

export const addComment = (id, message) =>
  client.post(`/tickets/${id}/comments`, { message });

export const deleteTicket = (id) => client.delete(`/tickets/${id}`);
export const getActivityLog = (id) => client.get(`/tickets/${id}/activity`);

export const updateTicket = (id, data) => client.patch(`/tickets/${id}/edit`, data);
export const deleteAttachment = (ticketId, attachmentId) =>
  client.delete(`/tickets/${ticketId}/attachments/${attachmentId}`);

// F2: Internal collaboration & shift handoffs
export const getTicketNotes = (id) => client.get(`/tickets/${id}/notes`);
export const createTicketNote = (id, data) => client.post(`/tickets/${id}/notes`, data);
export const getTicketHandoffs = (id) => client.get(`/tickets/${id}/handoffs`);
export const proposeHandoff = (id, data) => client.post(`/tickets/${id}/handoffs`, data);
export const decideHandoff = (handoffId, data) => client.post(`/handoffs/${handoffId}/decision`, data);

// F3: Live queue updates
export const getTicketChanges = (after) => client.get("/tickets/changes", { params: { after } });
