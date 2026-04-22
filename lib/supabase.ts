import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://lvqzniqerfvgyvnwrxfn.supabase.co";
const supabaseAnonKey = "sb_publishable_ItpQyY81fV8JSJxDgzII_w_D63rlw8W";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);