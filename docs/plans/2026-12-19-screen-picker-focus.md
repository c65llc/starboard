# New screen pointer focus delivery

1. Add a browser regression that separates pointer press from release and then
   exercises keyboard activation. Run against the unfixed production build.
2. Prevent pointer-down focus transfer on the transient New screen action.
3. Run the regression, unchanged creation tests and full local gates. Record
   exact source identity and outstanding packaged/native verification.
