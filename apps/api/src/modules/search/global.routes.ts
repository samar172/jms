import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../utils/asyncHandler";

const router = Router();

// Cmd+K global search — one call, a handful of results per entity type.
// Deliberately capped (5 each) and read-only; not a full-text search engine.
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const q = z.string().min(1).parse(req.query.q);
    const insensitive = { contains: q, mode: "insensitive" as const };

    // Items: every typed word must match somewhere on the item (name, serial,
    // design code, notes, category…), in any order — so "kundan necklace",
    // "necklace kundan" and "necklace SLV-0042" all find the right design.
    const words = q.split(/\s+/).filter(Boolean).slice(0, 8);
    if (words.length === 0) return res.json({ products: [], jobCards: [], karigars: [] });
    const wordMatches = (w: string) => {
      const c = { contains: w, mode: "insensitive" as const };
      return {
        OR: [
          { serialNo: c },
          { designName: c },
          { designCode: c },
          { legacyRef: c },
          { description: c },
          { category: { name: c } },
          { subcategory: { name: c } },
        ],
      };
    };

    const [products, jobCards, karigars] = await Promise.all([
      prisma.product.findMany({
        where: { AND: words.map(wordMatches) },
        select: { id: true, serialNo: true, designName: true, status: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.jobCard.findMany({
        where: { product: { OR: [{ serialNo: insensitive }, { designName: insensitive }] } },
        select: { id: true, status: true, product: { select: { serialNo: true, designName: true } } },
        take: 5,
      }),
      prisma.karigar.findMany({
        where: { name: insensitive },
        select: { id: true, name: true, code: true },
        take: 5,
      }),
    ]);

    res.json({ products, jobCards, karigars });
  })
);

export default router;
