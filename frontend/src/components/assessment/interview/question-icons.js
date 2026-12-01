// Icons for each question and each answer field in the health check.
import {
  Activity, AlertTriangle, Armchair, Baby, Bandage, BatteryLow, Bug, Building2, CalendarHeart, Cigarette, ClipboardList, Contrast, Droplet, Droplets, Egg, Eye, Flame, FlaskConical, Flower2, GlassWater, Globe, Hand, HeartCrack, HeartPulse, PenTool, RefreshCw, Scale, ShieldAlert, Soup, Stethoscope, TestTube2, Timer, TrendingDown, UserRound, Users, Vibrate, Waves, Weight,
} from 'lucide-react'


export const NODE_ICONS = {
  Building2, UserRound, Baby, CalendarHeart, Droplets, Stethoscope, AlertTriangle,
  ClipboardList, Scale, TestTube2, FlaskConical, PenTool, Timer, Users, Activity, Contrast,
  Globe, ShieldAlert, GlassWater, BatteryLow, HeartPulse, Armchair, Soup, Cigarette,
}

export const FIELD_ICONS = {
  frequent_urination: Droplets, excessive_thirst: GlassWater, weight_loss: TrendingDown,
  fatigue: BatteryLow, blurred_vision: Eye, slow_healing: Bandage, nausea: Waves,
  tingling_hands_feet: Hand, burning_sensation: Flame, numbness: Hand,
  frequent_infections: Bug, recurrent_uti_yeast: Bug, itchy_skin: Bandage,
  acanthosis_nigricans: Contrast, bed_wetting: Baby,
  sweating: Droplet, shaking: Vibrate, dizziness: RefreshCw, vomiting: Soup, abdominal_pain: HeartCrack,
  family_history: Users, obesity: Weight, hypertension: HeartPulse, sedentary_lifestyle: Armchair,
  gestational_history: Baby, smoking: Cigarette, high_cholesterol: Egg, pcos_history: Flower2,
  ethnicity_high_risk: Globe,
  dyslipidemia_low_hdl: Egg, dyslipidemia_high_tg: Egg, cardiovascular_disease: HeartPulse,
  macrosomia_history: Baby, sleep_apnea_history: Activity, alcohol_frequent: GlassWater,
  urine_ketones: TestTube2, unquenchable_thirst: GlassWater, severe_fatigue: BatteryLow,
  nocturia: Droplets, physical_inactivity: Armchair, sugary_diet: Soup,
}
