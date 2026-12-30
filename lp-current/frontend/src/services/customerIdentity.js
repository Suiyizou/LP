/** Normalize only server-confirmed identities; business scope remains the enterprise id. */
export function normalizeCustomerIdentity(response) {
  if (!response?.customer?.id) throw new Error("Invalid customer identity response");
  return {
    ...response,
    customer: {
      ...response.customer,
      memberId: response.member?.id ?? response.customer.memberId,
      memberDisplayName: response.member?.displayName ?? response.customer.memberDisplayName,
      username: response.member?.username ?? response.customer.username,
      passwordChangeRequired: Boolean(
        response.mustChangePassword ?? response.customer.passwordChangeRequired
      )
    }
  };
}
