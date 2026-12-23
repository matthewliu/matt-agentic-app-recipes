import Contacts
import ContactsUI
import ExpoModulesCore
import UIKit

public final class ContactMethodPickerModule: Module {
  private let picker = PropertyPicker()

  public func definition() -> ModuleDefinition {
    Name("ContactMethodPicker")

    AsyncFunction("pick") { (promise: Promise) in
      self.picker.present(from: self.appContext?.utilities?.currentViewController(), promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("cancel") {
      self.picker.cancel()
    }.runOnQueue(.main)

    OnDestroy {
      let picker = self.picker
      DispatchQueue.main.async { picker.cancel() }
    }
  }
}

// All access runs on the main queue. The system owns contact enumeration.
private final class PropertyPicker: NSObject, CNContactPickerDelegate, UIAdaptivePresentationControllerDelegate {
  private var controller: CNContactPickerViewController?
  private var pending: Promise?
  private var dismissing = false

  func present(from presenter: UIViewController?, promise: Promise) {
    guard pending == nil, !dismissing else {
      promise.reject("ERR_PICKER_BUSY", "A contact picker is already open.")
      return
    }
    guard let presenter, presenter.viewIfLoaded?.window != nil,
      presenter.presentedViewController == nil, !presenter.isBeingDismissed else {
      promise.reject("ERR_PICKER_UNAVAILABLE", "The contact picker cannot be presented.")
      return
    }

    let picker = CNContactPickerViewController()
    picker.delegate = self
    picker.displayedPropertyKeys = [CNContactPhoneNumbersKey, CNContactEmailAddressesKey]
    picker.predicateForEnablingContact = NSPredicate(
      format: "phoneNumbers.@count > 0 OR emailAddresses.@count > 0"
    )
    // Open the detail card even when the contact has only one method.
    picker.predicateForSelectionOfContact = NSPredicate(value: false)
    picker.predicateForSelectionOfProperty = NSPredicate(
      format: "key == %@ OR key == %@", CNContactPhoneNumbersKey, CNContactEmailAddressesKey
    )
    pending = promise
    controller = picker
    presenter.present(picker, animated: true)
    picker.presentationController?.delegate = self
  }

  func contactPicker(_ picker: CNContactPickerViewController, didSelect property: CNContactProperty) {
    let kind: String
    let value: String
    switch property.key {
    case CNContactPhoneNumbersKey:
      guard let phone = property.value as? CNPhoneNumber else { finish(nil); return }
      kind = "phone"
      value = phone.stringValue
    case CNContactEmailAddressesKey:
      guard let email = property.value as? String else { finish(nil); return }
      kind = "email"
      value = email
    default:
      finish(nil)
      return
    }
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { finish(nil); return }

    let nameKeys = CNContactFormatter.descriptorForRequiredKeys(for: .fullName)
    let name = property.contact.areKeysAvailable([nameKeys])
      ? CNContactFormatter.string(from: property.contact, style: .fullName) ?? ""
      : ""
    // Construct only the approved fields. Never serialize the contact object.
    finish(["name": name, "method": ["kind": kind, "label": kind, "value": trimmed]])
  }

  func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
    finish(nil)
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    finish(nil)
  }

  func cancel() {
    finish(nil)
  }

  private func finish(_ selection: [String: Any]?) {
    guard let promise = pending else { return }
    pending = nil
    let picker = controller
    controller = nil
    if let picker, picker.presentingViewController != nil {
      dismissing = true
      picker.dismiss(animated: true) { [weak self] in
        self?.dismissing = false
        promise.resolve(selection as Any?)
      }
    } else {
      promise.resolve(selection as Any?)
    }
  }
}
