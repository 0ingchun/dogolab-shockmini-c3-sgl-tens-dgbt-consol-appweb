// Component and voltage notes are user-supplied bench records, not regulation targets.
export const BOOST_PRESETS=Object.freeze({
  l330:Object.freeze({hz:50000,first:0.5,last:65,inductor_uh:330,output_cap_uf:4.7,unit:'uH',voltage:41}),
  l220m:Object.freeze({hz:16000,first:0.5,last:94,inductor_uh:220000,output_cap_uf:28.2,unit:'mH',voltage:56})
});
