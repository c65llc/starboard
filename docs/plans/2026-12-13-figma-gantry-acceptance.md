# Gantry fidelity acceptance plan

Related: #108

1. Create a one-frame temporary Starboard/Gantry project and drive the existing
   recorded-provider pull through the real command parser and filesystem.
2. Use public Gantry commands to create a pass, add the pulled original PNG as
   evidence and compare it; assert one scanned item and zero findings.
3. Change the comp PNG and require one drift with exit 1; pull again, require a
   cache miss/new render, and require a clean fidelity report with unchanged
   registry metadata. Check output for credential/reference leakage.
4. Provide an explicit tagged test lane and Make entry point with a trusted
   binary path, isolated Git state and no install/network dependency inside tests.
5. Verify the historical consumer failure when reproducible, the repaired released
   consumer, all default gates/builds, and precise verification limits before PR.
