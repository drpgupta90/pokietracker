/* Immunization schedule — IAP-ACVIP Recommended Immunization Schedule 2025
   (Shastri DD et al., Indian Pediatrics 2026;63:311–324), Table 2 + Fig. 1, routine vaccines 0–18 years.
   at:   age the visit is due, counted from the birthday ({d}, {w} weeks, {m} calendar months, {y} years).
   after: [earlier dose id, minimum gap] — the dose is due no earlier than that gap after the earlier dose
          was actually given, so a late dose pushes the next one.
   extra: true = recommended by IAP but not part of India's Universal Immunization Programme
          (shown with a dashed box, not labelled).
   sex:  only for that sex.                                                                  */
window.VACCINES = {
  source: "IAP-ACVIP Recommended Immunization Schedule 2025 (Indian Pediatrics 2026;63:311–324)",
  visits: [
    { id:"birth", label:"At birth", at:{d:0}, doses:[
      { id:"bcg",  name:"BCG", note:"Before discharge" },
      { id:"opv0", name:"OPV (birth dose)" },
      { id:"hb1",  name:"Hepatitis B-1", note:"Within 24 hours of birth" } ]},
    { id:"w6", label:"6 weeks", at:{w:6}, doses:[
      { id:"dtp1", name:"DTwP/DTaP-1" },
      { id:"ipv1", name:"IPV-1" },
      { id:"hib1", name:"Hib-1" },
      { id:"hb2",  name:"Hepatitis B-2", after:["hb1",{w:4}] },
      { id:"rv1",  name:"Rotavirus-1" },
      { id:"pcv1", name:"PCV-1" } ]},
    { id:"w10", label:"10 weeks", at:{w:10}, doses:[
      { id:"dtp2", name:"DTwP/DTaP-2", after:["dtp1",{w:4}] },
      { id:"ipv2", name:"IPV-2", after:["ipv1",{w:4}] },
      { id:"hib2", name:"Hib-2", after:["hib1",{w:4}] },
      { id:"hb3",  name:"Hepatitis B-3", after:["hb2",{w:4}] },
      { id:"rv2",  name:"Rotavirus-2", after:["rv1",{w:4}] },
      { id:"pcv2", name:"PCV-2", after:["pcv1",{w:4}] } ]},
    { id:"w14", label:"14 weeks", at:{w:14}, doses:[
      { id:"dtp3", name:"DTwP/DTaP-3", after:["dtp2",{w:4}] },
      { id:"ipv3", name:"IPV-3", after:["ipv2",{w:4}] },
      { id:"hib3", name:"Hib-3", after:["hib2",{w:4}] },
      { id:"hb4",  name:"Hepatitis B-4", after:["hb3",{w:4}], extra:true, note:"Only when given in a combination vaccine" },
      { id:"rv3",  name:"Rotavirus-3", after:["rv2",{w:4}], note:"Not needed with 2-dose brands (RV1)" },
      { id:"pcv3", name:"PCV-3", after:["pcv2",{w:4}] } ]},
    { id:"m6", label:"6 months", at:{m:6}, doses:[
      { id:"flu1", name:"Influenza-1", extra:true },
      { id:"tcv",  name:"Typhoid conjugate", extra:true, note:"Any time from 6 to 9 months · single dose" } ]},
    { id:"m7", label:"7 months", at:{m:7}, doses:[
      { id:"flu2", name:"Influenza-2", after:["flu1",{w:4}], extra:true } ]},
    { id:"m9", label:"9 months", at:{m:9}, doses:[
      { id:"mmr1", name:"MMR-1" } ]},
    { id:"m12", label:"12 months", at:{m:12}, doses:[
      { id:"hepa1", name:"Hepatitis A-1", extra:true, note:"Live vaccine: this single dose is enough" } ]},
    { id:"m15", label:"15 months", at:{m:15}, doses:[
      { id:"mmr2", name:"MMR-2", after:["mmr1",{w:4}] },
      { id:"var1", name:"Varicella-1", extra:true },
      { id:"pcvb", name:"PCV booster", after:["pcv3",{m:6}] } ]},
    { id:"m16", label:"16–18 months", at:{m:16}, doses:[
      { id:"dtpb1", name:"DTwP/DTaP booster-1", after:["dtp3",{m:6}] },
      { id:"hibb1", name:"Hib booster-1", after:["hib3",{m:6}] },
      { id:"ipvb1", name:"IPV booster-1", after:["ipv3",{m:6}] } ]},
    { id:"m18", label:"18–19 months", at:{m:18}, doses:[
      { id:"hepa2", name:"Hepatitis A-2", after:["hepa1",{m:6}], extra:true, note:"Only for the inactivated Hepatitis A vaccine" },
      { id:"var2",  name:"Varicella-2", after:["var1",{m:3}], extra:true } ]},
    { id:"fluy2", label:"Yearly flu", at:{m:19}, doses:[
      { id:"flua1", name:"Influenza (yearly)", after:["flu2",{m:12}], extra:true, note:"Every year until 5 years" } ]},
    { id:"fluy3", label:"Yearly flu", at:{m:31}, doses:[
      { id:"flua2", name:"Influenza (yearly)", after:["flua1",{m:12}], extra:true } ]},
    { id:"fluy4", label:"Yearly flu", at:{m:43}, doses:[
      { id:"flua3", name:"Influenza (yearly)", after:["flua2",{m:12}], extra:true } ]},
    { id:"y4", label:"4–6 years", at:{y:4}, doses:[
      { id:"dtpb2", name:"DTwP/DTaP booster-2", after:["dtpb1",{m:6}] },
      { id:"ipvb2", name:"IPV booster-2", after:["ipvb1",{m:6}] },
      { id:"mmr3",  name:"MMR-3", after:["mmr2",{w:4}] } ]},
    { id:"fluy5", label:"Yearly flu", at:{m:55}, doses:[
      { id:"flua4", name:"Influenza (yearly)", after:["flua3",{m:12}], extra:true } ]},
    { id:"y9", label:"9 years", at:{y:9}, doses:[
      { id:"hpv1", name:"HPV-1", extra:true, note:"Girls 9–15 years: a single dose is enough" },
      { id:"hpv2", name:"HPV-2", after:["hpv1",{m:6}], extra:true, sex:"boys", note:"Boys: second dose 6 months after the first" } ]},
    { id:"y10", label:"10 years", at:{y:10}, doses:[
      { id:"tdap", name:"Tdap" } ]},
    { id:"y16", label:"16–18 years", at:{y:16}, doses:[
      { id:"td", name:"Td/Tdap" } ]}
  ]
};
