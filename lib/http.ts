import { NextResponse } from "next/server";

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });

export const corsPreflight = () =>
  new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });

/** Resend API key. Also accepts RESEND_API, in case the variable was saved without "_KEY". */
export const resendKey = () => process.env.RESEND_API_KEY || process.env.RESEND_API || "";
