import client from "./client";

export const getDashboardStats = () => client.get("/dashboard/stats");
export const getWorkload = () => client.get("/dashboard/workload");
export const getDeliveries = () => client.get("/dashboard/deliveries");
export const retryDelivery = (id, data = {}) => client.post(`/deliveries/${id}/retry`, data);
