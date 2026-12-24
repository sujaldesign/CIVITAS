import {z} from "zod";
export const emailSchema=z.string().trim().email().max(254);
export const displayNameSchema=z.string().trim().min(2).max(60);
export const postBodySchema=z.string().trim().min(1).max(3000);
export const coordinatesSchema=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)});
