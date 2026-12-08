import express from "express";
import { listContacts } from "./db.js";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/customers/:customerId/contacts", (req, res) => {
  res.json(listContacts(req.params.customerId));
});
